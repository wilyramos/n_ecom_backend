// File: backend/src/modules/section/section.interfaces.ts

import { ISection } from './section.model';
import { ILegacyPaginationMeta, IPaginatedResponse } from '../../utils/pagination';

// ─── Listado administrativo ──────────────────────────────────────────────────

/**
 * `data` + `pagination` es el formato estándar (ver utils/pagination.ts).
 * `meta` se mantiene por compatibilidad.
 */
export interface IRespuestaSeccionesPaginadas extends IPaginatedResponse<ISection> {
    meta: ILegacyPaginationMeta;
}
