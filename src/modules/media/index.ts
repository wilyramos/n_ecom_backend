// File: backend/src/modules/media/index.ts
// API pública del módulo de medios. Otros módulos importan SOLO desde aquí.

export { default as mediaRouter } from './media.routes';
export { mediaService, MediaService } from './media.service';
export type { IngestResult, IngestStatus, UploadedFile } from './media.service';
export { registerMediaUsageProvider, findMediaReferences } from './media.usage';
export type { MediaReference, MediaUsageProvider } from './media.usage';
export { Media } from './media.model';
export type { IMedia } from './media.model';
export { MEDIA_FOLDERS, MEDIA_KINDS, MEDIA_LIMITS } from './media.constants';
export type { MediaFolder, MediaKind } from './media.constants';
