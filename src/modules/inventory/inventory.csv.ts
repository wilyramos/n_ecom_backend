// File: backend/src/modules/inventory/inventory.csv.ts
//
// Exportar stock y kardex a CSV, e importar un conteo físico desde CSV.

import { Types } from 'mongoose';
import Product from '../../models/Product';
import { generarCsv, numeroDeCelda, parsearCsv } from '../../utils/csv';
import {
  IFilaImportacion,
  IResultadoImportacion,
  MAX_FILAS_IMPORTACION,
  ModoImportacion,
  resumirImportacion,
} from '../../utils/importacion';
import { AppError } from '../../utils/AppError';
import { InventoryService } from './inventory.service';
import { IFiltrosMovimientos, IFiltrosStock } from './inventory.interfaces';
import { TipoMovimiento } from './inventory.model';

const MAX_EXPORTACION = 20000;

const fechaHora = (d: Date) =>
  new Date(d).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });

const ETIQUETA_TIPO: Record<TipoMovimiento, string> = {
  [TipoMovimiento.STOCK_INICIAL]: 'Stock inicial',
  [TipoMovimiento.VENTA_ONLINE]: 'Venta online',
  [TipoMovimiento.CANCELACION_ONLINE]: 'Cancelación online',
  [TipoMovimiento.DEVOLUCION_ONLINE]: 'Devolución online',
  [TipoMovimiento.VENTA_POS]: 'Venta en tienda',
  [TipoMovimiento.DEVOLUCION_POS]: 'Devolución en tienda',
  [TipoMovimiento.COMPRA]: 'Compra',
  [TipoMovimiento.AJUSTE_ENTRADA]: 'Ajuste: entrada',
  [TipoMovimiento.AJUSTE_SALIDA]: 'Ajuste: salida',
  [TipoMovimiento.AJUSTE_CONTEO]: 'Ajuste: conteo',
  [TipoMovimiento.EDICION_PRODUCTO]: 'Edición de producto',
};

/** Stock con los mismos filtros de la pantalla. Sirve también como plantilla para importar un conteo. */
export async function exportarStockCsv(filtros: Omit<IFiltrosStock, 'page' | 'limit'>): Promise<string> {
  const { data } = await InventoryService.listarStock({ ...filtros, page: 1, limit: MAX_EXPORTACION });
  return generarCsv(
    [
      { titulo: 'producto_id', valor: (f) => f.productoId },
      { titulo: 'variante_id', valor: (f) => f.varianteId ?? '' },
      { titulo: 'Producto', valor: (f) => f.nombre },
      { titulo: 'Variante', valor: (f) => f.varianteNombre ?? '' },
      { titulo: 'SKU', valor: (f) => f.sku ?? '' },
      { titulo: 'Categoría', valor: (f) => f.categoria ?? '' },
      { titulo: 'Precio', valor: (f) => f.precio.toFixed(2) },
      { titulo: 'Costo', valor: (f) => f.costo.toFixed(2) },
      { titulo: 'Stock', valor: (f) => f.stock },
      { titulo: 'Estado', valor: (f) => f.estado },
      { titulo: 'Activo', valor: (f) => (f.isActive ? 'Sí' : 'No') },
    ],
    data
  );
}

export async function exportarMovimientosCsv(filtros: Omit<IFiltrosMovimientos, 'page' | 'limit'>): Promise<string> {
  const { data } = await InventoryService.listarMovimientos({ ...filtros, page: 1, limit: MAX_EXPORTACION });
  type Usuario = { nombre?: string; apellidos?: string } | null;
  return generarCsv(
    [
      { titulo: 'Fecha', valor: (m) => fechaHora(m.createdAt) },
      { titulo: 'Tipo', valor: (m) => ETIQUETA_TIPO[m.tipo] ?? m.tipo },
      { titulo: 'Producto', valor: (m) => m.productoNombre },
      { titulo: 'Variante', valor: (m) => m.varianteNombre ?? '' },
      { titulo: 'SKU', valor: (m) => m.sku ?? '' },
      { titulo: 'Cantidad', valor: (m) => m.cantidad },
      { titulo: 'Stock resultante', valor: (m) => m.stockResultante ?? '' },
      { titulo: 'Referencia', valor: (m) => (m.referencia ? `${m.referencia.modelo} ${m.referencia.codigo ?? ''}`.trim() : '') },
      {
        titulo: 'Usuario',
        valor: (m) => {
          const u = m.usuario as unknown as Usuario;
          return u ? [u.nombre, u.apellidos].filter(Boolean).join(' ') : 'Sistema';
        },
      },
      { titulo: 'Motivo', valor: (m) => m.motivo ?? '' },
      { titulo: 'producto_id', valor: (m) => String(m.producto) },
      { titulo: 'variante_id', valor: (m) => (m.variante ? String(m.variante) : '') },
    ],
    data
  );
}

type ProductoConteo = {
  _id: Types.ObjectId;
  nombre: string;
  sku?: string;
  stock?: number;
  variants?: { _id: Types.ObjectId; nombre?: string; sku?: string; stock: number; atributos?: unknown }[];
};

const nombreVariante = (v?: { nombre?: string; atributos?: unknown }) => {
  if (!v) return '';
  if (v.nombre) return v.nombre;
  const attrs = v.atributos instanceof Map ? Object.fromEntries(v.atributos) : v.atributos;
  return attrs && typeof attrs === 'object' ? Object.values(attrs as Record<string, string>).join(' / ') : '';
};

const esId = (v?: string) => Boolean(v && /^[0-9a-fA-F]{24}$/.test(v));

/**
 * Conteo físico desde CSV. Cada fila identifica el ítem por variante_id, producto_id o SKU
 * y trae el stock contado en la columna "stock". Al aplicar, cada cambio es un ajuste de
 * conteo atómico registrado en el kardex.
 */
export async function importarConteoCsv(params: {
  csv: string;
  modo: ModoImportacion;
  motivo: string;
  usuarioId?: string;
}): Promise<IResultadoImportacion> {
  const { encabezados, filas } = parsearCsv(params.csv);
  const columnaStock = ['stock', 'stock_contado', 'stock_nuevo'].find((c) => encabezados.includes(c));
  if (!columnaStock) throw new AppError('El archivo debe tener una columna "Stock" con las unidades contadas.', 400);
  if (!['producto_id', 'variante_id', 'sku'].some((c) => encabezados.includes(c))) {
    throw new AppError('El archivo debe tener "producto_id", "variante_id" o "SKU" para identificar cada producto.', 400);
  }
  if (filas.length === 0) throw new AppError('El archivo no tiene filas.', 400);
  if (filas.length > MAX_FILAS_IMPORTACION) throw new AppError(`Máximo ${MAX_FILAS_IMPORTACION} filas por archivo.`, 400);

  // Carga en bloque de todos los productos referenciados
  const productoIds = new Set<string>();
  const varianteIds = new Set<string>();
  const skus = new Set<string>();
  filas.forEach((f) => {
    if (esId(f.producto_id)) productoIds.add(f.producto_id);
    if (esId(f.variante_id)) varianteIds.add(f.variante_id);
    if (f.sku) skus.add(f.sku);
  });
  const productos = await Product.find({
    $or: [
      { _id: { $in: [...productoIds].map((id) => new Types.ObjectId(id)) } },
      { 'variants._id': { $in: [...varianteIds].map((id) => new Types.ObjectId(id)) } },
      { sku: { $in: [...skus] } },
      { 'variants.sku': { $in: [...skus] } },
    ],
  })
    .select('nombre sku stock variants._id variants.nombre variants.sku variants.stock variants.atributos')
    .lean<ProductoConteo[]>();

  const porProducto = new Map(productos.map((p) => [String(p._id), p]));
  const porVariante = new Map<string, { p: ProductoConteo; v: NonNullable<ProductoConteo['variants']>[number] }>();
  const porSku = new Map<string, { p: ProductoConteo; v?: NonNullable<ProductoConteo['variants']>[number] }>();
  productos.forEach((p) => {
    if (p.sku) porSku.set(p.sku, { p });
    (p.variants ?? []).forEach((v) => {
      porVariante.set(String(v._id), { p, v });
      if (v.sku) porSku.set(v.sku, { p, v });
    });
  });

  const vistos = new Set<string>();
  const resultado: (IFilaImportacion & { objetivo?: { productoId: string; varianteId?: string; cantidad: number } })[] = [];

  filas.forEach((f, i) => {
    const fila = i + 2;
    let p: ProductoConteo | undefined;
    let v: NonNullable<ProductoConteo['variants']>[number] | undefined;

    if (esId(f.variante_id)) ({ p, v } = porVariante.get(f.variante_id) ?? {});
    else if (esId(f.producto_id)) p = porProducto.get(f.producto_id);
    else if (f.sku) ({ p, v } = porSku.get(f.sku) ?? {});

    const descripcion = p ? [p.nombre, nombreVariante(v)].filter(Boolean).join(' · ') : f.producto || f.sku || f.producto_id || '—';
    const error = (mensaje: string) => resultado.push({ fila, descripcion, estado: 'error', cambios: [], mensaje });

    if (!p) return error('No se encontró el producto (revisa el ID o el SKU).');
    if (!v && (p.variants?.length ?? 0) > 0) return error('El producto tiene variantes: indica variante_id o el SKU de la variante.');
    if (esId(f.producto_id) && v && String(p._id) !== f.producto_id) return error('La variante no pertenece a ese producto.');

    const clave = `${p._id}|${v?._id ?? ''}`;
    if (vistos.has(clave)) return error('Este producto/variante está repetido en el archivo.');
    vistos.add(clave);

    const valor = numeroDeCelda(f[columnaStock]);
    if (valor === null) return resultado.push({ fila, descripcion, estado: 'sin_cambios', cambios: [], mensaje: 'Stock vacío: se omite.' });
    if (!Number.isInteger(valor) || valor < 0 || valor > 100000) return error('El stock debe ser un número entero entre 0 y 100000.');

    const actual = Number(v ? v.stock : p.stock) || 0;
    if (actual === valor) return resultado.push({ fila, descripcion, estado: 'sin_cambios', cambios: [] });

    resultado.push({
      fila,
      descripcion,
      estado: 'cambia',
      cambios: [{ campo: 'Stock', antes: actual, despues: valor }],
      objetivo: { productoId: String(p._id), varianteId: v ? String(v._id) : undefined, cantidad: valor },
    });
  });

  if (params.modo === 'aplicar') {
    for (const r of resultado) {
      if (r.estado !== 'cambia' || !r.objetivo) continue;
      try {
        await InventoryService.ajustarStock({
          ...r.objetivo,
          tipo: 'conteo',
          motivo: `${params.motivo} (importación CSV)`.slice(0, 300),
          usuarioId: params.usuarioId,
        });
        r.estado = 'aplicado';
      } catch (e) {
        r.estado = 'fallo';
        r.mensaje = e instanceof Error ? e.message : 'No se pudo aplicar';
      }
    }
  }

  return resumirImportacion(
    params.modo,
    resultado.map(({ objetivo: _o, ...r }) => r)
  );
}
