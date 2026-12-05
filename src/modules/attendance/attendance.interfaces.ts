// File: backend/src/modules/attendance/attendance.interfaces.ts

import { IAttendance } from './attendance.model';
import { ILegacyPaginationMeta, IPaginatedResponse } from '../../utils/pagination';

// ─── DTOs ─────────────────────────────────────────────────────────────────────

export interface IAttendanceFilterDto {
    startDate?: string;
    endDate?: string;
    search?: string;
    page?: number;
    limit?: number;
}

// ─── Listados ────────────────────────────────────────────────────────────────

/**
 * `data` + `pagination` es el formato estándar (ver utils/pagination.ts).
 * `meta` se mantiene por compatibilidad.
 */
export interface IPaginatedAttendance extends IPaginatedResponse<IAttendance> {
    meta: ILegacyPaginationMeta;
    stats: {
        globalWorkHours: number;
        globalTotalRecords: number;
        globalActiveDays: number;
    };
}
