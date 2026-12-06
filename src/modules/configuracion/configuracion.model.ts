// File: backend/src/modules/configuracion/configuracion.model.ts

import mongoose, { Schema, Document } from 'mongoose';

/** Porcentaje de recargo por pagar con Mercado Pago (12 cuotas sin interés). Valor inicial: 12 */
export const MP_RECARGO_DEFAULT = 12;

/** Métodos de pago que ofrece el checkout online (coinciden con payment.provider del pedido) */
export const CLAVES_METODO_PAGO = ['culqi', 'powerpay', 'efectivo', 'mercadopago'] as const;
export type ClaveMetodoPago = (typeof CLAVES_METODO_PAGO)[number];

/** Lo que el admin puede editar de cada método. Lo que no se guarde toma el valor por defecto. */
export interface IMetodoPagoConfig {
  clave: ClaveMetodoPago;
  habilitado: boolean;
  nombre?: string;
  descripcion?: string;
  orden?: number;
}

export interface IConfiguracionPagos extends Document {
  clave: 'pagos';
  mpRecargoPorcentaje: number;
  /** Interruptor del admin: si está apagado, Mercado Pago no se muestra en el checkout */
  mercadopagoHabilitado: boolean;
  metodos: IMetodoPagoConfig[];
  updatedAt: Date;
}

const metodoPagoSchema = new Schema<IMetodoPagoConfig>(
  {
    clave: { type: String, enum: CLAVES_METODO_PAGO, required: true },
    habilitado: { type: Boolean, required: true },
    nombre: { type: String, trim: true, maxlength: 60 },
    descripcion: { type: String, trim: true, maxlength: 140 },
    orden: { type: Number, min: 0, max: 99 },
  },
  { _id: false }
);

const configuracionPagosSchema = new Schema<IConfiguracionPagos>(
  {
    clave: { type: String, required: true, unique: true, default: 'pagos' },
    mpRecargoPorcentaje: { type: Number, required: true, default: MP_RECARGO_DEFAULT, min: 0, max: 100 },
    mercadopagoHabilitado: { type: Boolean, required: true, default: false },
    metodos: { type: [metodoPagoSchema], default: [] },
  },
  { timestamps: true }
);

export const ConfiguracionPagos = mongoose.model<IConfiguracionPagos>(
  'ConfiguracionPagos',
  configuracionPagosSchema
);
