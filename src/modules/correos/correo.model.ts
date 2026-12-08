// File: backend/src/modules/correos/correo.model.ts
//
// Correos de marketing creados desde el panel (por ahora: borradores y envío de prueba).

import mongoose, { Schema, Document, Types } from 'mongoose';

export type EstadoCorreo = 'borrador' | 'enviado';

export interface ICorreo extends Document {
  /** Nombre interno para identificarlo en el panel */
  nombre: string;
  asunto: string;
  /** Texto que muestran las bandejas junto al asunto */
  preheader?: string;
  /** Etiqueta pequeña sobre el título, p. ej. "Nuevo lanzamiento" */
  etiqueta?: string;
  titulo: string;
  imagenUrl?: string;
  /** HTML simple (párrafos, negrita, listas, enlaces) */
  mensaje?: string;
  productos: Types.ObjectId[];
  cupon?: { codigo: string; texto?: string };
  boton?: { texto: string; url: string };
  estado: EstadoCorreo;
  ultimaPruebaAt?: Date;
  creadoPor?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const correoSchema = new Schema<ICorreo>(
  {
    nombre: { type: String, required: true, trim: true, maxlength: 120 },
    asunto: { type: String, required: true, trim: true, maxlength: 150 },
    preheader: { type: String, trim: true, maxlength: 200 },
    etiqueta: { type: String, trim: true, maxlength: 60 },
    titulo: { type: String, required: true, trim: true, maxlength: 150 },
    imagenUrl: { type: String, trim: true },
    mensaje: { type: String, maxlength: 20000 },
    productos: { type: [{ type: Schema.Types.ObjectId, ref: 'Product' }], default: [] },
    cupon: {
      codigo: { type: String, trim: true, uppercase: true, maxlength: 40 },
      texto: { type: String, trim: true, maxlength: 160 },
      _id: false,
    },
    boton: {
      texto: { type: String, trim: true, maxlength: 40 },
      url: { type: String, trim: true, maxlength: 500 },
      _id: false,
    },
    estado: { type: String, enum: ['borrador', 'enviado'], default: 'borrador' },
    ultimaPruebaAt: { type: Date },
    creadoPor: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

correoSchema.index({ updatedAt: -1 });

export default mongoose.model<ICorreo>('Correo', correoSchema);
