// File: backend/src/modules/users/users.interfaces.ts

import { IUser, UserTipoDocumento } from '../../models/User';
import { IPaginatedResponse } from '../../utils/pagination';

// ─── Listado ─────────────────────────────────────────────────────────────────

export interface IGetUsersQuery {
    page?: number;
    limit?: number;
    nombre?: string;
    email?: string;
    telefono?: string;
    numeroDocumento?: string;
    /** 'equipo' = todos menos clientes; 'clientes' = solo clientes; sin valor = todos (como antes) */
    tipo?: 'equipo' | 'clientes';
}

/** Asignación de acceso a un miembro del equipo */
export interface IAsignacionRol {
    rol: 'cliente' | 'administrador' | 'vendedor' | 'colaborador';
    /** Rol personalizado (su rol base reemplaza a "rol") */
    rolPersonalizado?: string | null;
}

/** Quien realiza la acción */
export interface IActorEquipo {
    id: string;
    permisos: import('../roles/roles.permisos').Permiso[];
}

/**
 * `data` + `pagination` es el formato estándar (ver utils/pagination.ts).
 * `users`, `totalUsers`, `currentPage` y `totalPages` se mantienen por compatibilidad.
 */
export interface IPaginatedUsersResponse extends IPaginatedResponse<IUser> {
    totalUsers: number;
    currentPage: number;
    totalPages: number;
    users: IUser[];
}

export interface ISyncCheckoutProfileInput {
    nombre?: string;
    apellidos?: string;
    telefono?: string;
    tipoDocumento?: UserTipoDocumento | string;
    numeroDocumento?: string;
}
