// File: backend/src/modules/advertisement/advertisement.interfaces.ts

import { IAdvertisement } from './advertisement.model';
import { ILegacyPaginationMeta, IPaginatedResponse } from '../../utils/pagination';

// ─── Listado administrativo ──────────────────────────────────────────────────

/**
 * `data` + `pagination` es el formato estándar (ver utils/pagination.ts).
 * `meta` se mantiene por compatibilidad.
 */
export interface IRespuestaAvisosPaginados extends IPaginatedResponse<IAdvertisement> {
    meta: ILegacyPaginationMeta;
}
