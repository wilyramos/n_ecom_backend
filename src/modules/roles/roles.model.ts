// File: backend/src/modules/roles/roles.model.ts

import mongoose, { Schema, Document } from 'mongoose';
import { LISTA_PERMISOS, Permiso, ROLES_BASE, RolBase } from './roles.permisos';

/**
 * Rol personalizado. Se asigna sobre un rol base (que define a qué partes del
 * sistema entra el usuario) y afina los permisos sensibles.
 */
export interface IRol extends Document {
  nombre: string;
  descripcion?: string;
  rolBase: RolBase;
  permisos: Permiso[];
  createdAt: Date;
  updatedAt: Date;
}

const rolSchema = new Schema<IRol>(
  {
    nombre: { type: String, required: true, trim: true, maxlength: 50 },
    descripcion: { type: String, trim: true, maxlength: 200 },
    rolBase: { type: String, enum: ROLES_BASE, required: true },
    permisos: { type: [{ type: String, enum: LISTA_PERMISOS }], default: [] },
  },
  { timestamps: true }
);

// Nombre único sin distinguir mayúsculas
rolSchema.index({ nombre: 1 }, { unique: true, collation: { locale: 'es', strength: 2 } });

const Rol = mongoose.model<IRol>('Rol', rolSchema, 'roles');
export default Rol;
