// File: backend/src/modules/section/section.interfaces.ts

import { ISection, SectionType } from './section.model';
import { ILegacyPaginationMeta, IPaginatedResponse } from '../../utils/pagination';

// ─── Listado administrativo ──────────────────────────────────────────────────

/** Valores válidos de tipo (deben coincidir con el enum del modelo) */
export const SECTION_TYPES: readonly SectionType[] = ['featured_collections', 'product_grid', 'rich_text', 'image_gallery'];

export interface ISeccionesFiltrosAdmin {
    type?: SectionType;
    isActive?: boolean;
}

/**
 * `data` + `pagination` es el formato estándar (ver utils/pagination.ts).
 * `meta` se mantiene por compatibilidad.
 */
export interface IRespuestaSeccionesPaginadas extends IPaginatedResponse<ISection> {
    meta: ILegacyPaginationMeta;
}
