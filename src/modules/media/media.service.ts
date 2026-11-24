// File: backend/src/modules/media/media.service.ts

import fs from 'fs';
import { AppError } from '../../utils/AppError';
import { Media, IMedia } from './media.model';
import { mediaStorage, MediaStorage } from './media.storage';
import { detectMediaFormat, sha256File } from './media.detect';
import { findMediaReferences, MediaReference } from './media.usage';
import { MEDIA_LIMITS, MediaFolder, MediaKind } from './media.constants';

export interface UploadedFile {
    path: string;
    originalname: string;
    size: number;
}

export interface IngestOptions {
    folder: MediaFolder;
    userId?: string;
    title?: string;
    alt?: string;
}

export type IngestStatus = 'created' | 'reused' | 'rejected';

export interface IngestResult {
    originalName: string;
    status: IngestStatus;
    media?: IMedia;
    error?: string;
}

export interface ListOptions {
    kind?: MediaKind;
    folder?: MediaFolder;
    q?: string;
    sort?: 'newest' | 'oldest' | 'name' | 'size';
    page: number;
    limit: number;
}

const SORT_MAP: Record<NonNullable<ListOptions['sort']>, Record<string, 1 | -1>> = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    name: { originalName: 1, _id: 1 },
    size: { bytes: -1, _id: -1 },
};

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class MediaService {
    constructor(private readonly storage: MediaStorage = mediaStorage) {}

    /**
     * Ingesta uno o varios archivos. Cada archivo se procesa de forma independiente:
     * un archivo inválido no cancela el resto del lote.
     */
    async ingest(files: UploadedFile[], options: IngestOptions): Promise<IngestResult[]> {
        const results: IngestResult[] = [];
        try {
            for (const file of files) {
                results.push(await this.ingestOne(file, options));
            }
        } finally {
            // Limpieza del temporal de multer, incluso si algo falla a mitad del lote.
            await Promise.all(files.map((f) => fs.promises.unlink(f.path).catch(() => undefined)));
        }
        return results;
    }

    private async ingestOne(file: UploadedFile, options: IngestOptions): Promise<IngestResult> {
        const originalName = file.originalname;

        const detected = await detectMediaFormat(file.path);
        if (!detected) {
            return { originalName, status: 'rejected', error: 'Formato de archivo no permitido' };
        }

        const limit = detected.kind === 'video' ? MEDIA_LIMITS.videoBytes : MEDIA_LIMITS.imageBytes;
        if (file.size > limit) {
            const mb = Math.round(limit / (1024 * 1024));
            return { originalName, status: 'rejected', error: `Excede el tamaño máximo de ${mb} MB` };
        }

        const checksum = await sha256File(file.path);

        // Reutilización: si el contenido ya existe en la biblioteca, no se vuelve a subir.
        const existing = await Media.findOne({ checksum });
        if (existing) {
            return { originalName, status: 'reused', media: existing };
        }

        const stored = await this.storage.upload(file.path, { kind: detected.kind, folder: options.folder });

        try {
            const media = await Media.create({
                kind: detected.kind,
                folder: options.folder,
                providerId: stored.providerId,
                url: stored.url,
                posterUrl: stored.posterUrl,
                format: detected.format,
                mimeType: detected.mimeType,
                bytes: stored.bytes || file.size,
                width: stored.width,
                height: stored.height,
                duration: stored.duration,
                checksum,
                originalName,
                title: options.title || originalName.replace(/\.[^.]+$/, ''),
                alt: options.alt,
                createdBy: options.userId,
            });
            return { originalName, status: 'created', media };
        } catch (error: any) {
            // Carrera: otra petición subió el mismo contenido a la vez. Se descarta
            // el asset recién subido y se devuelve el que ya existe.
            await this.storage.destroy(stored.providerId, detected.kind).catch(() => undefined);
            if (error?.code === 11000) {
                const winner = await Media.findOne({ checksum });
                if (winner) return { originalName, status: 'reused', media: winner };
            }
            throw error;
        }
    }

    async list(options: ListOptions): Promise<{ items: IMedia[]; total: number; page: number; limit: number; totalPages: number }> {
        const filter: Record<string, unknown> = {};
        if (options.kind) filter.kind = options.kind;
        if (options.folder) filter.folder = options.folder;
        if (options.q) {
            const pattern = new RegExp(escapeRegex(options.q), 'i');
            filter.$or = [{ title: pattern }, { originalName: pattern }, { alt: pattern }];
        }

        const skip = (options.page - 1) * options.limit;
        const sort = SORT_MAP[options.sort ?? 'newest'];
        const [items, total] = await Promise.all([
            // Índice compuesto por createdAt; el orden por nombre/tamaño usa el índice de colección
            Media.find(filter).sort(sort).skip(skip).limit(options.limit).lean<IMedia[]>(),
            Media.countDocuments(filter),
        ]);

        return {
            items: items as unknown as IMedia[],
            total,
            page: options.page,
            limit: options.limit,
            totalPages: Math.max(1, Math.ceil(total / options.limit)),
        };
    }

    async getById(id: string): Promise<IMedia> {
        const media = await Media.findById(id);
        if (!media) throw new AppError('Medio no encontrado', 404);
        return media;
    }

    async update(id: string, data: { title?: string; alt?: string }): Promise<IMedia> {
        const media = await Media.findByIdAndUpdate(id, data, { new: true, runValidators: true });
        if (!media) throw new AppError('Medio no encontrado', 404);
        return media;
    }

    /** Devuelve las referencias que impiden eliminar el medio. */
    async getUsage(id: string): Promise<MediaReference[]> {
        const media = await this.getById(id);
        return findMediaReferences(this.urlsOf(media));
    }

    /**
     * Elimina el medio del proveedor y de la biblioteca.
     * Se bloquea si algún módulo todavía lo referencia, para no romper el sitio.
     */
    async remove(id: string): Promise<void> {
        const media = await this.getById(id);

        const references = await findMediaReferences(this.urlsOf(media));
        if (references.length > 0) {
            throw new AppError(
                `El medio está en uso en ${references.length} lugar(es). Quítalo de esas entidades antes de eliminarlo.`,
                409
            );
        }

        try {
            await this.storage.destroy(media.providerId, media.kind);
        } catch {
            throw new AppError('No se pudo eliminar el archivo del proveedor. Inténtalo de nuevo.', 502);
        }

        await media.deleteOne();
    }

    private urlsOf(media: IMedia): string[] {
        return [media.url, media.posterUrl].filter((u): u is string => Boolean(u));
    }
}

export const mediaService = new MediaService();
