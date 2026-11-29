// File: backend/src/modules/configuracion/configuracion.model.ts

import mongoose, { Schema, Document } from 'mongoose';

/** Porcentaje de recargo por pagar con Mercado Pago (12 cuotas sin interés). Valor inicial: 12 */
export const MP_RECARGO_DEFAULT = 12;

export interface IConfiguracionPagos extends Document {
  clave: 'pagos';
  mpRecargoPorcentaje: number;
  /** Interruptor del admin: si está apagado, Mercado Pago no se muestra en el checkout */
  mercadopagoHabilitado: boolean;
  updatedAt: Date;
}

const configuracionPagosSchema = new Schema<IConfiguracionPagos>(
  {
    clave: { type: String, required: true, unique: true, default: 'pagos' },
    mpRecargoPorcentaje: { type: Number, required: true, default: MP_RECARGO_DEFAULT, min: 0, max: 100 },
    mercadopagoHabilitado: { type: Boolean, required: true, default: false },
  },
  { timestamps: true }
);

export const ConfiguracionPagos = mongoose.model<IConfiguracionPagos>(
  'ConfiguracionPagos',
  configuracionPagosSchema
);
