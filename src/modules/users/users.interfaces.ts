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
