// File: backend/src/modules/advertisement/advertisement.interfaces.ts

import { AdLayoutType, IAdvertisement } from './advertisement.model';
import { ILegacyPaginationMeta, IPaginatedResponse } from '../../utils/pagination';

// ─── Listado administrativo ──────────────────────────────────────────────────

/** Valores válidos de layout (deben coincidir con el enum del modelo) */
export const AD_LAYOUTS: readonly AdLayoutType[] = ['top_bar', 'modal_popup'];

export interface IAvisosFiltrosAdmin {
    layout?: AdLayoutType;
    isActive?: boolean;
}

/**
 * `data` + `pagination` es el formato estándar (ver utils/pagination.ts).
 * `meta` se mantiene por compatibilidad.
 */
export interface IRespuestaAvisosPaginados extends IPaginatedResponse<IAdvertisement> {
    meta: ILegacyPaginationMeta;
}
