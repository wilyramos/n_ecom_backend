// File: backend/src/modules/media/media.controller.ts

import { Request, Response } from 'express';
import { catchAsync } from '../../utils/catchAsync';
import { AppError } from '../../utils/AppError';
import { mediaService } from './media.service';
import { collectUploadedFiles } from './media.upload';
import {
    listMediaQuerySchema,
    mediaIdParamSchema,
    updateMediaBodySchema,
    uploadMediaBodySchema,
} from './media.schema';

const parseOrThrow = <T>(schema: { safeParse: (v: unknown) => any }, value: unknown): T => {
    const result = schema.safeParse(value);
    if (!result.success) {
        const message = result.error.issues[0]?.message ?? 'Datos inválidos';
        throw new AppError(message, 400);
    }
    return result.data as T;
};

export const uploadMedia = catchAsync(async (req: Request, res: Response) => {
    const files = collectUploadedFiles(req);
    if (files.length === 0) {
        throw new AppError('No se recibieron archivos', 400);
    }

    const body = parseOrThrow<{ folder: any; title?: string; alt?: string }>(uploadMediaBodySchema, req.body);
    const userId = req.user?._id?.toString();

    const results = await mediaService.ingest(
        files.map((f) => ({ path: f.path, originalname: f.originalname, size: f.size })),
        { folder: body.folder, title: body.title, alt: body.alt, userId }
    );

    const succeeded = results.filter((r) => r.status !== 'rejected').length;
    // Si ningún archivo del lote es válido, la petición completa falla.
    res.status(succeeded > 0 ? 201 : 422).json({
        message: `${succeeded} de ${results.length} archivo(s) procesado(s)`,
        results: results.map((r) => ({
            originalName: r.originalName,
            status: r.status,
            error: r.error,
            media: r.media,
        })),
    });
});

export const listMedia = catchAsync(async (req: Request, res: Response) => {
    const query = parseOrThrow<any>(listMediaQuerySchema, req.query);
    const data = await mediaService.list(query);
    res.status(200).json(data);
});

export const getMedia = catchAsync(async (req: Request, res: Response) => {
    const { id } = parseOrThrow<{ id: string }>(mediaIdParamSchema, req.params);
    res.status(200).json(await mediaService.getById(id));
});

export const updateMedia = catchAsync(async (req: Request, res: Response) => {
    const { id } = parseOrThrow<{ id: string }>(mediaIdParamSchema, req.params);
    const body = parseOrThrow<{ title?: string; alt?: string }>(updateMediaBodySchema, req.body);
    res.status(200).json(await mediaService.update(id, body));
});

export const getMediaUsage = catchAsync(async (req: Request, res: Response) => {
    const { id } = parseOrThrow<{ id: string }>(mediaIdParamSchema, req.params);
    const references = await mediaService.getUsage(id);
    res.status(200).json({ inUse: references.length > 0, references });
});

export const deleteMedia = catchAsync(async (req: Request, res: Response) => {
    const { id } = parseOrThrow<{ id: string }>(mediaIdParamSchema, req.params);
    await mediaService.remove(id);
    res.status(200).json({ message: 'Medio eliminado' });
});
