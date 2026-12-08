// File: backend/src/modules/inventory/inventory.model.ts

import mongoose, { Schema, Document, Types } from 'mongoose';

/** Origen de cada movimiento de stock (kardex) */
export enum TipoMovimiento {
  STOCK_INICIAL = 'stock_inicial',
  VENTA_ONLINE = 'venta_online',
  CANCELACION_ONLINE = 'cancelacion_online',
  DEVOLUCION_ONLINE = 'devolucion_online',
  VENTA_POS = 'venta_pos',
  DEVOLUCION_POS = 'devolucion_pos',
  COMPRA = 'compra',
  AJUSTE_ENTRADA = 'ajuste_entrada',
  AJUSTE_SALIDA = 'ajuste_salida',
  AJUSTE_CONTEO = 'ajuste_conteo',
  EDICION_PRODUCTO = 'edicion_producto',
}

export type ModeloReferencia = 'Pedido' | 'Sale' | 'Purchase';

export interface IReferenciaMovimiento {
  modelo: ModeloReferencia;
  id: Types.ObjectId;
  /** Código legible: codigoPedido, receiptNumber, etc. */
  codigo?: string;
}

export interface IMovimientoInventario extends Document {
  tipo: TipoMovimiento;
  producto: Types.ObjectId;
  variante?: Types.ObjectId;
  /** Snapshots para que el kardex siga legible si el producto cambia o se elimina */
  productoNombre: string;
  varianteNombre?: string;
  sku?: string;
  /** Variación de unidades: positiva = entrada, negativa = salida */
  cantidad: number;
  /** Stock de la variante (o del producto simple) después del movimiento */
  stockResultante?: number;
  referencia?: IReferenciaMovimiento;
  motivo?: string;
  usuario?: Types.ObjectId;
  createdAt: Date;
}

const referenciaSchema = new Schema<IReferenciaMovimiento>(
  {
    modelo: { type: String, enum: ['Pedido', 'Sale', 'Purchase'], required: true },
    id: { type: Schema.Types.ObjectId, required: true },
    codigo: { type: String, trim: true },
  },
  { _id: false }
);

const movimientoInventarioSchema = new Schema<IMovimientoInventario>(
  {
    tipo: { type: String, enum: Object.values(TipoMovimiento), required: true },
    producto: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variante: { type: Schema.Types.ObjectId },
    productoNombre: { type: String, required: true, trim: true },
    varianteNombre: { type: String, trim: true },
    sku: { type: String, trim: true },
    cantidad: { type: Number, required: true },
    stockResultante: { type: Number },
    referencia: { type: referenciaSchema },
    motivo: { type: String, trim: true, maxlength: 300 },
    usuario: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

movimientoInventarioSchema.index({ createdAt: -1 });
movimientoInventarioSchema.index({ producto: 1, createdAt: -1 });
movimientoInventarioSchema.index({ tipo: 1, createdAt: -1 });
movimientoInventarioSchema.index({ 'referencia.id': 1 });

const MovimientoInventario = mongoose.model<IMovimientoInventario>(
  'MovimientoInventario',
  movimientoInventarioSchema,
  'movimientos_inventario'
);
export default MovimientoInventario;
