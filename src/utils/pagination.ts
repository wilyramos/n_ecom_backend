// File: backend/src/utils/pagination.ts

/**
 * Formato estándar de paginación para los listados de la API
 * (el mismo que usa /api/pedidos). El frontend lo consume con
 * AdminTablePagination: { total, page, limit, totalPages }.
 */
export interface IPaginationMeta {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
}

export interface IPaginatedResponse<T> {
    data: T[];
    pagination: IPaginationMeta;
}

export function buildPagination(total: number, page: number, limit: number): IPaginationMeta {
    return {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
    };
}

/**
 * Formato anterior `meta` (advertisements, sections, pages, sliders, attendance).
 * Se mantiene por compatibilidad junto a `pagination` hasta migrar a todos sus consumidores.
 */
export interface ILegacyPaginationMeta {
    total: number;
    page: number;
    limit: number;
    pages: number;
}
