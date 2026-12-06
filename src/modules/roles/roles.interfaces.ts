// File: backend/src/modules/roles/roles.interfaces.ts

import { Permiso, RolBase } from './roles.permisos';

export interface IRolDTO {
  _id: string;
  nombre: string;
  descripcion: string;
  rolBase: RolBase;
  permisos: Permiso[];
  /** Usuarios activos que tienen asignado el rol */
  usuarios: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IRolInput {
  nombre: string;
  descripcion?: string;
  rolBase: RolBase;
  permisos: Permiso[];
}

export interface ICatalogoPermisos {
  permisos: { clave: Permiso; grupo: string; nombre: string; descripcion: string }[];
  rolesBase: { clave: RolBase; nombre: string; permisos: Permiso[] }[];
}

/** Usuario mínimo necesario para resolver permisos (req.user de cualquiera de los dos middlewares) */
export interface IUsuarioConRol {
  _id?: unknown;
  rol?: string;
  rolPersonalizado?: unknown;
}
