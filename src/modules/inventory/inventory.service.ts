// File: backend/src/modules/inventory/inventory.service.ts

import { PipelineStage, Types } from 'mongoose';
import Product from '../../models/Product';
import { AppError } from '../../utils/AppError';
import { buildPagination, IPaginatedResponse } from '../../utils/pagination';
import { fechaLima, textoARegex } from '../../utils/query';
import MovimientoInventario, { IMovimientoInventario, TipoMovimiento } from './inventory.model';
import {
  IAjusteStockInput,
  IContextoMovimiento,
  IFilaStock,
  IFiltrosMovimientos,
  IFiltrosStock,
  IItemStock,
  IMovimientoInput,
  IRespuestaStock,
  IResultadoAjuste,
  IResumenStock,
} from './inventory.interfaces';

const esObjectId = (id: unknown): id is string =>
  typeof id === 'string' && Types.ObjectId.isValid(id) && /^[0-9a-fA-F]{24}$/.test(id);

const aObjectId = (id: string | Types.ObjectId) =>
  typeof id === 'string' ? new Types.ObjectId(id) : id;

/** Nombre legible de una variante: su nombre o sus atributos ("Negro / 128GB") */
const nombreVariante = (v?: { nombre?: string; atributos?: unknown } | null): string | undefined => {
  if (!v) return undefined;
  if (v.nombre) return v.nombre;
  const attrs = v.atributos instanceof Map ? Object.fromEntries(v.atributos) : v.atributos;
  const valores = attrs && typeof attrs === 'object' ? Object.values(attrs as Record<string, string>) : [];
  return valores.length ? valores.join(' / ') : undefined;
};

const TIPO_POR_AJUSTE = {
  entrada: TipoMovimiento.AJUSTE_ENTRADA,
  salida: TipoMovimiento.AJUSTE_SALIDA,
  conteo: TipoMovimiento.AJUSTE_CONTEO,
} as const;

type ProductoStockLean = {
  _id: Types.ObjectId;
  nombre: string;
  sku?: string;
  stock?: number;
  variants?: Array<{ _id?: Types.ObjectId; nombre?: string; sku?: string; stock: number; atributos?: unknown }>;
};

export class InventoryService {
  // ───────────────────────────────────────────────────────────────────────────
  // KARDEX: registro de movimientos
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Guarda movimientos en el kardex. Nunca lanza error: si el registro falla,
   * la operación de stock que lo originó (venta, pedido, ajuste) no se revierte.
   */
  static async registrarMovimientos(movimientos: IMovimientoInput[]): Promise<void> {
    const validos = movimientos.filter((m) => m.cantidad !== 0 && m.productoId);
    if (validos.length === 0) return;

    try {
      const ids = [...new Set(validos.map((m) => String(m.productoId)))].map((id) => new Types.ObjectId(id));
      const productos = await Product.find({ _id: { $in: ids } })
        .select('nombre sku stock variants._id variants.nombre variants.sku variants.stock variants.atributos')
        .lean<ProductoStockLean[]>();
      const porId = new Map(productos.map((p) => [String(p._id), p]));

      const docs = validos.map((m) => {
        const producto = porId.get(String(m.productoId));
        const variante = m.varianteId
          ? producto?.variants?.find((v) => String(v._id) === String(m.varianteId))
          : undefined;

        return {
          tipo: m.tipo,
          producto: aObjectId(m.productoId),
          variante: m.varianteId ? aObjectId(m.varianteId) : undefined,
          productoNombre: producto?.nombre ?? 'Producto eliminado',
          varianteNombre: nombreVariante(variante),
          sku: variante?.sku || producto?.sku || undefined,
          cantidad: m.cantidad,
          stockResultante: m.varianteId ? variante?.stock : producto?.stock,
          referencia: m.referencia,
          motivo: m.motivo,
          usuario: m.usuarioId ? aObjectId(m.usuarioId) : undefined,
        };
      });

      await MovimientoInventario.insertMany(docs, { ordered: false });
    } catch (error) {
      console.error('❌ [Inventario] No se pudo registrar el kardex:', error);
    }
  }

  /** Convierte ítems de venta/pedido en movimientos del mismo tipo y signo */
  static movimientosDeItems(
    items: IItemStock[],
    tipo: TipoMovimiento,
    signo: 1 | -1,
    ctx: IContextoMovimiento = {}
  ): IMovimientoInput[] {
    return items.map((item) => ({
      tipo,
      productoId: item.productId,
      varianteId: item.variantId || undefined,
      cantidad: signo * Math.abs(item.quantity),
      referencia: ctx.referencia,
      motivo: ctx.motivo,
      usuarioId: ctx.usuarioId,
    }));
  }

  /** Foto del stock por variante ('' = producto sin variantes), para comparar antes/después de editar */
  static snapshotStock(producto: {
    stock?: number;
    variants?: Array<{ _id?: Types.ObjectId | string; stock?: number }>;
  }): Map<string, number> {
    const mapa = new Map<string, number>();
    if (producto.variants && producto.variants.length > 0) {
      producto.variants.forEach((v) => mapa.set(String(v._id), Number(v.stock) || 0));
    } else {
      mapa.set('', Number(producto.stock) || 0);
    }
    return mapa;
  }

  /** Registra en el kardex la diferencia entre dos fotos de stock de un producto */
  static async registrarDiferencias(
    productoId: string | Types.ObjectId,
    antes: Map<string, number>,
    despues: Map<string, number>,
    tipo: TipoMovimiento,
    ctx: IContextoMovimiento = {}
  ): Promise<void> {
    const claves = new Set([...antes.keys(), ...despues.keys()]);
    const movimientos: IMovimientoInput[] = [];
    claves.forEach((clave) => {
      const delta = (despues.get(clave) ?? 0) - (antes.get(clave) ?? 0);
      if (delta !== 0) {
        movimientos.push({
          tipo,
          productoId,
          varianteId: clave || undefined,
          cantidad: delta,
          motivo: ctx.motivo,
          usuarioId: ctx.usuarioId,
        });
      }
    });
    await this.registrarMovimientos(movimientos);
  }

  // ───────────────────────────────────────────────────────────────────────────
  // PEDIDOS ONLINE (firmas existentes; el contexto es opcional)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Descuenta stock usando operadores atómicos ($inc) tras confirmar pago
   */
  static async descontarStockItems(items: IItemStock[], ctx: IContextoMovimiento = {}): Promise<void> {
    for (const item of items) {
      await this.incrementarStock(item, -Math.abs(item.quantity));
    }
    await this.registrarMovimientos(
      this.movimientosDeItems(items, TipoMovimiento.VENTA_ONLINE, -1, ctx)
    );
  }

  /**
   * Restablece/Repone stock cuando se cancela o reembolsa un pedido
   */
  static async reponerStockItems(
    items: IItemStock[],
    ctx: IContextoMovimiento = {},
    tipo: TipoMovimiento = TipoMovimiento.CANCELACION_ONLINE
  ): Promise<void> {
    for (const item of items) {
      await this.incrementarStock(item, Math.abs(item.quantity));
    }
    await this.registrarMovimientos(this.movimientosDeItems(items, tipo, 1, ctx));
  }

  /** $inc atómico sobre la variante y el total del producto (o solo el producto si es simple) */
  private static async incrementarStock(item: IItemStock, delta: number): Promise<void> {
    const productId = aObjectId(item.productId);
    if (item.variantId) {
      await Product.updateOne(
        { _id: productId, 'variants._id': aObjectId(item.variantId) },
        { $inc: { 'variants.$.stock': delta, stock: delta } }
      );
    } else {
      await Product.updateOne({ _id: productId }, { $inc: { stock: delta } });
    }
  }

  /**
   * Ajuste manual directo de stock (fija un valor). Se mantiene por compatibilidad.
   */
  static async ajustarStockManual(productId: string, nuevoStock: number, variantId?: string): Promise<void> {
    await this.ajustarStock({
      productoId: productId,
      varianteId: variantId,
      tipo: 'conteo',
      cantidad: Math.max(0, Number(nuevoStock)),
      motivo: 'Ajuste manual',
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // AJUSTES DESDE EL PANEL
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Entrada, salida o conteo físico. La actualización es atómica y condicionada:
   * una salida no puede dejar stock negativo y un conteo falla si el stock cambió
   * mientras se ajustaba (por ejemplo, por una venta en paralelo).
   */
  static async ajustarStock(input: IAjusteStockInput): Promise<IResultadoAjuste> {
    if (!esObjectId(input.productoId)) throw new AppError('Producto no válido', 400);
    if (input.varianteId && !esObjectId(input.varianteId)) throw new AppError('Variante no válida', 400);

    const producto = await Product.findById(input.productoId)
      .select('nombre stock variants._id variants.stock')
      .lean<ProductoStockLean>();
    if (!producto) throw new AppError('Producto no encontrado', 404);

    const tieneVariantes = (producto.variants?.length ?? 0) > 0;
    if (tieneVariantes && !input.varianteId) {
      throw new AppError('Este producto tiene variantes: selecciona la variante a ajustar', 400);
    }
    if (!tieneVariantes && input.varianteId) {
      throw new AppError('Este producto no tiene variantes', 400);
    }

    const variante = input.varianteId
      ? producto.variants!.find((v) => String(v._id) === input.varianteId)
      : undefined;
    if (input.varianteId && !variante) throw new AppError('Variante no encontrada', 404);

    const actual = Number(variante ? variante.stock : producto.stock) || 0;
    const cantidad = Math.trunc(input.cantidad);

    let delta: number;
    if (input.tipo === 'entrada') delta = cantidad;
    else if (input.tipo === 'salida') delta = -cantidad;
    else delta = cantidad - actual;

    if (input.tipo === 'salida' && actual < cantidad) {
      throw new AppError(`Stock insuficiente: hay ${actual} unidad(es) disponibles`, 400);
    }
    if (delta === 0) {
      return { productoId: input.productoId, varianteId: input.varianteId, stockAnterior: actual, stockActual: actual, cantidad: 0 };
    }

    const pid = new Types.ObjectId(input.productoId);
    let resultado;

    if (variante) {
      const vid = new Types.ObjectId(input.varianteId);
      const condicion =
        input.tipo === 'salida'
          ? { _id: vid, stock: { $gte: cantidad } }
          : input.tipo === 'conteo'
            ? { _id: vid, stock: actual }
            : { _id: vid };
      resultado = await Product.updateOne(
        { _id: pid, variants: { $elemMatch: condicion } },
        { $inc: { 'variants.$.stock': delta, stock: delta } }
      );
    } else {
      const condicionStock =
        input.tipo === 'salida'
          ? { stock: { $gte: cantidad } }
          : input.tipo === 'conteo'
            ? { stock: actual === 0 ? { $in: [0, null] } : actual }
            : {};
      resultado = await Product.updateOne({ _id: pid, ...condicionStock }, { $inc: { stock: delta } });
    }

    if (resultado.matchedCount === 0) {
      throw new AppError('El stock cambió mientras se ajustaba. Recarga e inténtalo de nuevo.', 409);
    }

    await this.registrarMovimientos([
      {
        tipo: TIPO_POR_AJUSTE[input.tipo],
        productoId: pid,
        varianteId: input.varianteId,
        cantidad: delta,
        motivo: input.motivo,
        usuarioId: input.usuarioId,
      },
    ]);

    return {
      productoId: input.productoId,
      varianteId: input.varianteId,
      stockAnterior: actual,
      stockActual: actual + delta,
      cantidad: delta,
    };
  }

  /**
   * Corrige el stock total de los productos con variantes para que sea la suma
   * de sus variantes (corrige descuadres históricos).
   */
  static async recalcularStockTotal(): Promise<{ revisados: number; corregidos: number }> {
    const productos = await Product.find({ 'variants.0': { $exists: true } })
      .select('stock variants.stock')
      .lean<ProductoStockLean[]>();

    const operaciones = productos
      .map((p) => ({ p, suma: (p.variants ?? []).reduce((acc, v) => acc + (Number(v.stock) || 0), 0) }))
      .filter(({ p, suma }) => (Number(p.stock) || 0) !== suma)
      .map(({ p, suma }) => ({
        updateOne: { filter: { _id: p._id }, update: { $set: { stock: suma } } },
      }));

    if (operaciones.length > 0) await Product.bulkWrite(operaciones);
    return { revisados: productos.length, corregidos: operaciones.length };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // CONSULTAS
  // ───────────────────────────────────────────────────────────────────────────

  /** Stock por variante/producto con resumen general (KPIs) y paginación */
  static async listarStock(f: IFiltrosStock): Promise<IRespuestaStock> {
    const matchProducto: Record<string, unknown> = {};
    if (!f.incluirInactivos) matchProducto.isActive = true;
    if (f.categoria && esObjectId(f.categoria)) matchProducto.categoria = new Types.ObjectId(f.categoria);

    const regex = textoARegex(f.search);

    const sort: Record<string, 1 | -1> =
      f.orden === 'stock_desc'
        ? { stock: -1, nombre: 1 }
        : f.orden === 'nombre'
          ? { nombre: 1, varianteNombre: 1 }
          : f.orden === 'valor_desc'
            ? { valorVenta: -1, nombre: 1 }
            : { stock: 1, nombre: 1 };

    const pipeline: PipelineStage[] = [
      { $match: matchProducto },
      {
        $project: {
          nombre: 1,
          categoria: 1,
          isActive: 1,
          filas: {
            $cond: [
              { $gt: [{ $size: { $ifNull: ['$variants', []] } }, 0] },
              {
                $map: {
                  input: '$variants',
                  as: 'v',
                  in: {
                    varianteId: '$$v._id',
                    varianteNombre: { $ifNull: ['$$v.nombre', null] },
                    atributos: '$$v.atributos',
                    sku: { $ifNull: ['$$v.sku', '$sku'] },
                    stock: { $ifNull: ['$$v.stock', 0] },
                    precio: { $ifNull: ['$$v.precio', '$precio'] },
                    costo: { $ifNull: ['$$v.costo', '$costo'] },
                    imagen: {
                      $ifNull: [
                        { $arrayElemAt: [{ $ifNull: ['$$v.imagenes', []] }, 0] },
                        { $arrayElemAt: [{ $ifNull: ['$imagenes', []] }, 0] },
                      ],
                    },
                  },
                },
              },
              [
                {
                  varianteId: null,
                  varianteNombre: null,
                  atributos: null,
                  sku: '$sku',
                  stock: { $ifNull: ['$stock', 0] },
                  precio: '$precio',
                  costo: '$costo',
                  imagen: { $arrayElemAt: [{ $ifNull: ['$imagenes', []] }, 0] },
                },
              ],
            ],
          },
        },
      },
      { $unwind: '$filas' },
      {
        $project: {
          _id: 0,
          productoId: '$_id',
          nombre: 1,
          categoria: 1,
          isActive: 1,
          varianteId: '$filas.varianteId',
          varianteNombre: '$filas.varianteNombre',
          atributos: '$filas.atributos',
          sku: { $ifNull: ['$filas.sku', null] },
          stock: '$filas.stock',
          precio: { $ifNull: ['$filas.precio', 0] },
          costo: { $ifNull: ['$filas.costo', 0] },
          imagen: { $ifNull: ['$filas.imagen', null] },
        },
      },
      {
        $addFields: {
          estado: {
            $switch: {
              branches: [
                { case: { $lte: ['$stock', 0] }, then: 'agotado' },
                { case: { $lte: ['$stock', f.umbral] }, then: 'bajo' },
              ],
              default: 'disponible',
            },
          },
          valorCosto: { $multiply: [{ $max: ['$stock', 0] }, '$costo'] },
          valorVenta: { $multiply: [{ $max: ['$stock', 0] }, '$precio'] },
        },
      },
    ];

    if (regex) {
      pipeline.push({ $match: { $or: [{ nombre: regex }, { sku: regex }, { varianteNombre: regex }] } });
    }

    const matchEstado: PipelineStage.FacetPipelineStage[] = f.estado ? [{ $match: { estado: f.estado } }] : [];

    pipeline.push({
      $facet: {
        resumen: [
          {
            $group: {
              _id: null,
              totalSkus: { $sum: 1 },
              agotados: { $sum: { $cond: [{ $eq: ['$estado', 'agotado'] }, 1, 0] } },
              bajos: { $sum: { $cond: [{ $eq: ['$estado', 'bajo'] }, 1, 0] } },
              unidades: { $sum: { $max: ['$stock', 0] } },
              valorCosto: { $sum: '$valorCosto' },
              valorVenta: { $sum: '$valorVenta' },
            },
          },
        ],
        total: [...matchEstado, { $count: 'n' }],
        data: [
          ...matchEstado,
          { $sort: sort },
          { $skip: (f.page - 1) * f.limit },
          { $limit: f.limit },
          { $lookup: { from: 'categories', localField: 'categoria', foreignField: '_id', as: 'cat' } },
          { $addFields: { categoria: { $ifNull: [{ $arrayElemAt: ['$cat.nombre', 0] }, null] } } },
          { $project: { cat: 0, valorCosto: 0, valorVenta: 0 } },
        ],
      },
    });

    const [res] = await Product.aggregate(pipeline);
    const resumenRaw = res?.resumen?.[0];
    const resumen: IResumenStock = {
      totalSkus: resumenRaw?.totalSkus ?? 0,
      agotados: resumenRaw?.agotados ?? 0,
      bajos: resumenRaw?.bajos ?? 0,
      unidades: resumenRaw?.unidades ?? 0,
      valorCosto: Number((resumenRaw?.valorCosto ?? 0).toFixed(2)),
      valorVenta: Number((resumenRaw?.valorVenta ?? 0).toFixed(2)),
    };
    const total = res?.total?.[0]?.n ?? 0;

    const data: IFilaStock[] = (res?.data ?? []).map((fila: Record<string, unknown>) => ({
      productoId: String(fila.productoId),
      varianteId: fila.varianteId ? String(fila.varianteId) : null,
      nombre: fila.nombre as string,
      varianteNombre:
        nombreVariante({ nombre: fila.varianteNombre as string | undefined, atributos: fila.atributos }) ?? null,
      sku: (fila.sku as string) || null,
      imagen: (fila.imagen as string) || null,
      categoria: (fila.categoria as string) || null,
      isActive: Boolean(fila.isActive),
      stock: Number(fila.stock) || 0,
      precio: Number(fila.precio) || 0,
      costo: Number(fila.costo) || 0,
      estado: fila.estado as IFilaStock['estado'],
    }));

    return { data, pagination: buildPagination(total, f.page, f.limit), resumen, umbral: f.umbral };
  }

  /** Kardex paginado con filtros */
  static async listarMovimientos(f: IFiltrosMovimientos): Promise<IPaginatedResponse<IMovimientoInventario>> {
    const query: Record<string, unknown> = {};
    if (f.tipo) query.tipo = f.tipo;
    if (f.productoId && esObjectId(f.productoId)) query.producto = new Types.ObjectId(f.productoId);
    if (f.varianteId && esObjectId(f.varianteId)) query.variante = new Types.ObjectId(f.varianteId);

    const desde = fechaLima(f.dateFrom);
    const hasta = fechaLima(f.dateTo, true);
    if (desde || hasta) {
      query.createdAt = { ...(desde ? { $gte: desde } : {}), ...(hasta ? { $lte: hasta } : {}) };
    }

    const regex = textoARegex(f.search);
    if (regex) {
      query.$or = [{ productoNombre: regex }, { varianteNombre: regex }, { sku: regex }, { 'referencia.codigo': regex }];
    }

    const [data, total] = await Promise.all([
      MovimientoInventario.find(query)
        .sort({ createdAt: -1 })
        .skip((f.page - 1) * f.limit)
        .limit(f.limit)
        .populate('usuario', 'nombre apellidos')
        .lean<IMovimientoInventario[]>(),
      MovimientoInventario.countDocuments(query),
    ]);

    return { data, pagination: buildPagination(total, f.page, f.limit) };
  }
}
