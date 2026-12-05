// File: backend/src/modules/page/page.interfaces.ts

import { IPage } from './page.model';
import { ILegacyPaginationMeta, IPaginatedResponse } from '../../utils/pagination';

// ─── Listado administrativo ──────────────────────────────────────────────────

/**
 * `data` + `pagination` es el formato estándar (ver utils/pagination.ts).
 * `meta` se mantiene por compatibilidad.
 */
export interface IRespuestaPaginasPaginadas extends IPaginatedResponse<IPage> {
    meta: ILegacyPaginationMeta;
}
