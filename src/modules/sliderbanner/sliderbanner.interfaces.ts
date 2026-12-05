// File: backend/src/modules/sliderbanner/sliderbanner.interfaces.ts

import { ISliderBanner } from './sliderbanner.model';
import { ILegacyPaginationMeta, IPaginatedResponse } from '../../utils/pagination';

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export interface GetAllAdminDto {
    page?: number;
    limit?: number;
    isActive?: boolean;
    search?: string;
    layout?: string;
}

export interface ReorderItemDto {
    id: string;
    order: number;
}

// ─── Listado administrativo ──────────────────────────────────────────────────

/**
 * `data` + `pagination` es el formato estándar (ver utils/pagination.ts).
 * `meta` se mantiene por compatibilidad.
 */
export interface IRespuestaBannersPaginados extends IPaginatedResponse<ISliderBanner> {
    meta: ILegacyPaginationMeta;
}
