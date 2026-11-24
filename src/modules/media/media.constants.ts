// File: backend/src/modules/media/media.constants.ts
// Configuración del módulo de medios. Todo lo que el resto del sistema necesita
// saber sobre los límites y carpetas vive aquí.

export const MEDIA_KINDS = ['image', 'video'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/**
 * Carpetas lógicas. Se usan para organizar el almacenamiento remoto
 * (ej. `neoshop/products/...`) y para filtrar la biblioteca en el admin.
 */
export const MEDIA_FOLDERS = [
    'products',
    'categories',
    'brands',
    'collections',
    'sliders',
    'sections',
    'advertisements',
    'general',
] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

export const MEDIA_ROOT_FOLDER = 'neoshop';

export const MEDIA_LIMITS = {
    /** Tamaño máximo por imagen (bytes). */
    imageBytes: 10 * 1024 * 1024,
    /** Tamaño máximo por video (bytes). */
    videoBytes: 100 * 1024 * 1024,
    /** Archivos máximos por petición de subida. */
    maxFilesPerRequest: 20,
    /** Límite de paginación de la biblioteca. */
    maxPageSize: 100,
    defaultPageSize: 24,
} as const;

/** Tipos de archivo aceptados. Se validan por firma binaria, nunca solo por extensión. */
export type DetectedFormat = {
    kind: MediaKind;
    format: string;
    mimeType: string;
};

export const MIME_BY_FORMAT: Record<string, string> = {
    jpg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
    avif: 'image/avif',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webm: 'video/webm',
};
