// File: backend/src/modules/product/product.csv.ts
//
// Exportar el catálogo a CSV e importar actualizaciones de precio, costo y estado.
// La importación NO crea productos ni cambia stock (el stock se ajusta desde
// Inventario → Importar conteo, que lo registra en el kardex).

import { Types } from 'mongoose';
import Product from '../../models/Product';
import { booleanoDeCelda, generarCsv, numeroDeCelda, parsearCsv } from '../../utils/csv';
import {
  ICambioCampo,
  IFilaImportacion,
  IResultadoImportacion,
  MAX_FILAS_IMPORTACION,
  ModoImportacion,
  resumirImportacion,
} from '../../utils/importacion';
import { AppError } from '../../utils/AppError';

type Variante = {
  _id: Types.ObjectId;
  nombre?: string;
  sku?: string;
  precio?: number;
  precioComparativo?: number;
  costo?: number;
  stock?: number;
  atributos?: unknown;
};

type ProductoCsv = {
  _id: Types.ObjectId;
  nombre: string;
  slug: string;
  sku?: string;
  precio?: number;
  precioComparativo?: number;
  costo?: number;
  stock?: number;
  isActive: boolean;
  categoria?: { nombre?: string } | null;
  brand?: { nombre?: string } | null;
  variants?: Variante[];
};

const nombreVariante = (v?: Variante) => {
  if (!v) return '';
  if (v.nombre) return v.nombre;
  const attrs = v.atributos instanceof Map ? Object.fromEntries(v.atributos) : v.atributos;
  return attrs && typeof attrs === 'object' ? Object.values(attrs as Record<string, string>).join(' / ') : '';
};

const dinero = (n?: number | null) => (n === undefined || n === null ? '' : Number(n).toFixed(2));
const esId = (v?: string) => Boolean(v && /^[0-9a-fA-F]{24}$/.test(v));

/** Una fila por variante (o por producto si no tiene variantes) */
export async function exportarProductosCsv(): Promise<string> {
  const productos = await Product.find()
    .sort({ nombre: 1 })
    .populate('categoria', 'nombre')
    .populate('brand', 'nombre')
    .select('nombre slug sku precio precioComparativo costo stock isActive categoria brand variants')
    .lean<ProductoCsv[]>();

  const filas = productos.flatMap((p) =>
    (p.variants?.length ? p.variants : [undefined]).map((v) => ({ p, v }))
  );

  return generarCsv(
    [
      { titulo: 'producto_id', valor: ({ p }) => String(p._id) },
      { titulo: 'variante_id', valor: ({ v }) => (v ? String(v._id) : '') },
      { titulo: 'Producto', valor: ({ p }) => p.nombre },
      { titulo: 'Variante', valor: ({ v }) => nombreVariante(v) },
      { titulo: 'SKU', valor: ({ p, v }) => (v ? v.sku : p.sku) ?? '' },
      { titulo: 'Categoría', valor: ({ p }) => p.categoria?.nombre ?? '' },
      { titulo: 'Marca', valor: ({ p }) => p.brand?.nombre ?? '' },
      { titulo: 'Precio', valor: ({ p, v }) => dinero(v ? v.precio ?? p.precio : p.precio) },
      { titulo: 'Precio comparativo', valor: ({ p, v }) => dinero(v ? v.precioComparativo : p.precioComparativo) },
      { titulo: 'Costo', valor: ({ p, v }) => dinero(v ? v.costo ?? p.costo : p.costo) },
      { titulo: 'Stock', valor: ({ p, v }) => (v ? v.stock : p.stock) ?? 0 },
      { titulo: 'Activo', valor: ({ p }) => (p.isActive ? 'Sí' : 'No') },
      { titulo: 'Slug', valor: ({ p }) => p.slug },
    ],
    filas
  );
}

/**
 * Actualiza precio, precio comparativo, costo y estado desde CSV.
 * Celda vacía = no cambiar. Precio comparativo 0 = quitarlo.
 */
export async function importarProductosCsv(params: { csv: string; modo: ModoImportacion }): Promise<IResultadoImportacion> {
  const { encabezados, filas } = parsearCsv(params.csv);
  if (!['producto_id', 'variante_id', 'sku'].some((c) => encabezados.includes(c))) {
    throw new AppError('El archivo debe tener "producto_id", "variante_id" o "SKU" para identificar cada producto.', 400);
  }
  if (!['precio', 'precio_comparativo', 'costo', 'activo'].some((c) => encabezados.includes(c))) {
    throw new AppError('El archivo no tiene columnas para actualizar (Precio, Precio comparativo, Costo o Activo).', 400);
  }
  if (filas.length === 0) throw new AppError('El archivo no tiene filas.', 400);
  if (filas.length > MAX_FILAS_IMPORTACION) throw new AppError(`Máximo ${MAX_FILAS_IMPORTACION} filas por archivo.`, 400);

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
    .select('nombre sku precio precioComparativo costo isActive variants')
    .lean<ProductoCsv[]>();

  const porProducto = new Map(productos.map((p) => [String(p._id), p]));
  const porVariante = new Map<string, { p: ProductoCsv; v: Variante }>();
  const porSku = new Map<string, { p: ProductoCsv; v?: Variante }>();
  productos.forEach((p) => {
    if (p.sku) porSku.set(p.sku, { p });
    (p.variants ?? []).forEach((v) => {
      porVariante.set(String(v._id), { p, v });
      if (v.sku) porSku.set(v.sku, { p, v });
    });
  });

  type Operacion = { productoId: string; varianteId?: string; set: Record<string, unknown>; unset: Record<string, ''> };
  const resultado: (IFilaImportacion & { op?: Operacion })[] = [];
  const vistos = new Set<string>();
  const activoPorProducto = new Map<string, { valor: boolean; fila: number }>();

  filas.forEach((f, i) => {
    const fila = i + 2;
    let p: ProductoCsv | undefined;
    let v: Variante | undefined;
    if (esId(f.variante_id)) ({ p, v } = porVariante.get(f.variante_id) ?? {});
    else if (esId(f.producto_id)) p = porProducto.get(f.producto_id);
    else if (f.sku) ({ p, v } = porSku.get(f.sku) ?? {});

    const descripcion = p ? [p.nombre, nombreVariante(v)].filter(Boolean).join(' · ') : f.producto || f.sku || f.producto_id || '—';
    const error = (mensaje: string) => resultado.push({ fila, descripcion, estado: 'error', cambios: [], mensaje });

    if (!p) return error('No se encontró el producto (revisa el ID o el SKU).');
    if (esId(f.producto_id) && v && String(p._id) !== f.producto_id) return error('La variante no pertenece a ese producto.');

    const clave = `${p._id}|${v?._id ?? ''}`;
    if (vistos.has(clave)) return error('Este producto/variante está repetido en el archivo.');
    vistos.add(clave);

    const precio = numeroDeCelda(f.precio);
    const comparativo = numeroDeCelda(f.precio_comparativo);
    const costo = numeroDeCelda(f.costo);
    const activo = booleanoDeCelda(f.activo);

    if (activo === undefined) return error('"Activo" debe ser Sí o No.');

    const tieneVariantes = (p.variants?.length ?? 0) > 0;
    if (tieneVariantes && !v && (precio !== null || comparativo !== null || costo !== null)) {
      return error('Este producto tiene variantes: los precios y costos se actualizan por variante (variante_id o SKU de la variante).');
    }

    // "Activo" es del producto: todas sus filas deben coincidir
    if (activo !== null) {
      const previo = activoPorProducto.get(String(p._id));
      if (previo && previo.valor !== activo) {
        return error(`"Activo" no coincide con la fila ${previo.fila} del mismo producto.`);
      }
      activoPorProducto.set(String(p._id), { valor: activo, fila });
    }

    // Valores actuales y finales
    const actual = {
      precio: Number(v ? v.precio ?? p.precio : p.precio) || 0,
      comparativo: (v ? v.precioComparativo : p.precioComparativo) ?? null,
      costo: Number(v ? v.costo ?? p.costo : p.costo) || 0,
    };

    // Solo se validan los valores que cambian (un precio 0 que ya existe y no se toca no es error)
    if (precio !== null && precio !== actual.precio && !(Number.isFinite(precio) && precio > 0)) {
      return error('El precio debe ser un número mayor a 0.');
    }
    if (comparativo !== null && !(Number.isFinite(comparativo) && comparativo >= 0)) return error('El precio comparativo no es válido.');
    if (costo !== null && costo !== actual.costo && !(Number.isFinite(costo) && costo >= 0)) return error('El costo no es válido.');
    const precioFinal = precio ?? actual.precio;
    if (comparativo !== null && comparativo > 0 && comparativo < precioFinal) {
      return error('El precio comparativo debe ser mayor o igual al precio (o 0 para quitarlo).');
    }

    const cambios: ICambioCampo[] = [];
    const prefijo = v ? 'variants.$.' : '';
    const set: Record<string, unknown> = {};
    const unset: Record<string, ''> = {};

    if (precio !== null && precio !== actual.precio) {
      cambios.push({ campo: 'Precio', antes: actual.precio, despues: precio });
      set[`${prefijo}precio`] = precio;
    }
    if (comparativo !== null) {
      const nuevo = comparativo > 0 ? comparativo : null;
      if (nuevo !== actual.comparativo) {
        cambios.push({ campo: 'Precio comparativo', antes: actual.comparativo, despues: nuevo });
        if (nuevo === null) unset[`${prefijo}precioComparativo`] = '';
        else set[`${prefijo}precioComparativo`] = nuevo;
      }
    }
    if (costo !== null && costo !== actual.costo) {
      cambios.push({ campo: 'Costo', antes: actual.costo, despues: costo });
      set[`${prefijo}costo`] = costo;
    }
    if (activo !== null && activo !== p.isActive) {
      cambios.push({ campo: 'Activo', antes: p.isActive, despues: activo });
      set.isActive = activo;
    }

    if (cambios.length === 0) return resultado.push({ fila, descripcion, estado: 'sin_cambios', cambios: [] });
    resultado.push({
      fila,
      descripcion,
      estado: 'cambia',
      cambios,
      op: { productoId: String(p._id), varianteId: v ? String(v._id) : undefined, set, unset },
    });
  });

  if (params.modo === 'aplicar') {
    for (const r of resultado) {
      if (r.estado !== 'cambia' || !r.op) continue;
      try {
        const filtro: Record<string, unknown> = { _id: new Types.ObjectId(r.op.productoId) };
        if (r.op.varianteId) filtro['variants._id'] = new Types.ObjectId(r.op.varianteId);
        const update: Record<string, unknown> = {};
        if (Object.keys(r.op.set).length) update.$set = r.op.set;
        if (Object.keys(r.op.unset).length) update.$unset = r.op.unset;
        const res = await Product.updateOne(filtro, update, { runValidators: true });
        if (res.matchedCount === 0) throw new Error('El producto ya no existe');
        r.estado = 'aplicado';
      } catch (e) {
        r.estado = 'fallo';
        r.mensaje = e instanceof Error ? e.message : 'No se pudo aplicar';
      }
    }
  }

  return resumirImportacion(
    params.modo,
    resultado.map(({ op: _op, ...r }) => r)
  );
}
