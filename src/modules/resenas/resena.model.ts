// File: backend/src/modules/resenas/resena.model.ts
//
// Comentarios de Google del negocio. Se importan desde el admin (copiar y pegar desde
// Google Maps); el admin elige cuáles se muestran en la portada y en qué orden.

import mongoose, { Schema, Document } from 'mongoose';

export type OrigenResena = 'google' | 'manual';

export interface IResena extends Document {
  autor: string;
  texto: string;
  /** 1 a 5 */
  estrellas: number;
  /** Fecha aproximada (Google solo muestra "hace 2 semanas") */
  fecha: Date;
  foto?: string;
  /** Respuesta del propietario, si se copió */
  respuesta?: string;
  /** Se muestra en la portada */
  visible: boolean;
  /** Posición en la portada (menor = primero) */
  orden: number;
  /** Evita duplicados al volver a pegar los mismos comentarios */
  huella: string;
  origen: OrigenResena;
  createdAt: Date;
  updatedAt: Date;
}

const resenaSchema = new Schema<IResena>(
  {
    autor: { type: String, required: true, trim: true, maxlength: 120 },
    texto: { type: String, default: '', trim: true, maxlength: 4000 },
    estrellas: { type: Number, required: true, min: 1, max: 5, default: 5 },
    fecha: { type: Date, required: true, default: Date.now },
    foto: { type: String, trim: true },
    respuesta: { type: String, trim: true, maxlength: 4000 },
    visible: { type: Boolean, default: false },
    orden: { type: Number, default: 0 },
    huella: { type: String, required: true, unique: true },
    origen: { type: String, enum: ['google', 'manual'], default: 'google' },
  },
  { timestamps: true }
);

resenaSchema.index({ visible: 1, orden: 1, fecha: -1 });
resenaSchema.index({ fecha: -1 });

export default mongoose.model<IResena>('Resena', resenaSchema);
