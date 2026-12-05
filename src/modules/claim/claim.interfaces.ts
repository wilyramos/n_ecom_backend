// File: backend/src/modules/claim/claim.interfaces.ts

import { HydratedDocument } from 'mongoose';
import { IClaim } from './claim.model';
import { IPaginationMeta } from '../../utils/pagination';

// ─── Listado administrativo ──────────────────────────────────────────────────

export interface IClaimFiltrosAdmin {
    estado?: string;
    search?: string;
    limit?: number;
    page?: number;
}

/**
 * `pagination` es el formato estándar (ver utils/pagination.ts).
 * `total`, `page` y `pages` se mantienen por compatibilidad.
 */
export interface IRespuestaReclamosPaginados {
    claims: HydratedDocument<IClaim>[];
    pagination: IPaginationMeta;
    total: number;
    page: number;
    pages: number;
}
