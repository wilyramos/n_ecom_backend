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

/** Logo de un medio de pago que se muestra en la tienda (footer y ficha de producto) */
export interface ILogoPago {
  nombre: string;
  /** URL de Cloudinary o ruta local de /public (ej. /payments/bcp.png) */
  imagen: string;
  activo: boolean;
}

export const MAX_LOGOS_PAGO = 20;

export interface IConfiguracionPagos extends Document {
  clave: 'pagos';
  mpRecargoPorcentaje: number;
  /** Interruptor del admin: si está apagado, Mercado Pago no se muestra en el checkout */
  mercadopagoHabilitado: boolean;
  metodos: IMetodoPagoConfig[];
  /** null o vacío sin guardar = se usan los logos por defecto. El orden del arreglo es el orden en la tienda */
  logos?: ILogoPago[] | null;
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

const logoPagoSchema = new Schema<ILogoPago>(
  {
    nombre: { type: String, required: true, trim: true, maxlength: 60 },
    imagen: { type: String, required: true, trim: true, maxlength: 500 },
    activo: { type: Boolean, required: true, default: true },
  },
  { _id: false }
);

const configuracionPagosSchema = new Schema<IConfiguracionPagos>(
  {
    clave: { type: String, required: true, unique: true, default: 'pagos' },
    mpRecargoPorcentaje: { type: Number, required: true, default: MP_RECARGO_DEFAULT, min: 0, max: 100 },
    mercadopagoHabilitado: { type: Boolean, required: true, default: false },
    metodos: { type: [metodoPagoSchema], default: [] },
    // Sin default: "undefined" significa que el admin nunca los configuró (se usan los de siempre)
    logos: { type: [logoPagoSchema], default: undefined },
  },
  { timestamps: true }
);

export const ConfiguracionPagos = mongoose.model<IConfiguracionPagos>(
  'ConfiguracionPagos',
  configuracionPagosSchema
);
