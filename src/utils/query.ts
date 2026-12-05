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

/** Escapa un texto para usarlo dentro de una RegExp (evita errores 500 y patrones costosos) */
export function escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** RegExp insensible a mayúsculas a partir de texto libre del usuario, o undefined si está vacío */
export function textoARegex(text: unknown): RegExp | undefined {
    if (typeof text !== 'string' || !text.trim()) return undefined;
    return new RegExp(escapeRegex(text.trim().slice(0, 100)), 'i');
}

/** "YYYY-MM-DD" → Date al inicio (o fin) del día en hora de Lima (-05:00) */
export function fechaLima(fecha: string | undefined, finDelDia = false): Date | undefined {
    if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return undefined;
    return new Date(`${fecha}T${finDelDia ? '23:59:59.999' : '00:00:00.000'}-05:00`);
}
