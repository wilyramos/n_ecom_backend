// File: backend/src/utils/query.ts

/** 'true' → true, 'false' → false, cualquier otro valor → undefined (sin filtro) */
export function parseBooleanQuery(value: unknown): boolean | undefined {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return undefined;
}

/** Devuelve el valor solo si está en la lista permitida (evita filtros arbitrarios) */
export function parseEnumQuery<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
    return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}
