// File: backend/src/modules/media/media.upload.ts
// Middleware de subida propio del módulo. Escribe a un temporal y deja que el
// servicio valide el contenido real. El límite por petición es el del video (el mayor).

import multer from 'multer';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextFunction, Request, Response } from 'express';
import { AppError } from '../../utils/AppError';
import { MEDIA_LIMITS } from './media.constants';

const TMP_DIR = path.join(os.tmpdir(), 'neoshop-media');
fs.mkdirSync(TMP_DIR, { recursive: true });

const multerInstance = multer({
    storage: multer.diskStorage({ destination: TMP_DIR }),
    limits: {
        fileSize: MEDIA_LIMITS.videoBytes,
        files: MEDIA_LIMITS.maxFilesPerRequest,
    },
});

/** Acepta el campo `files` (múltiple) o `file` (único). */
export const uploadMediaFiles = (req: Request, res: Response, next: NextFunction) => {
    const handler = multerInstance.fields([
        { name: 'files', maxCount: MEDIA_LIMITS.maxFilesPerRequest },
        { name: 'file', maxCount: 1 },
    ]);

    handler(req, res, (err: unknown) => {
        if (!err) return next();
        const code = (err as { code?: string }).code;
        if (code === 'LIMIT_FILE_SIZE') {
            return next(new AppError('Archivo demasiado grande', 413));
        }
        if (code === 'LIMIT_FILE_COUNT' || code === 'LIMIT_UNEXPECTED_FILE') {
            return next(new AppError(
                `Máximo ${MEDIA_LIMITS.maxFilesPerRequest} archivos por petición`,
                400
            ));
        }
        return next(new AppError('Error al procesar la subida', 400));
    });
};

/** Une `files` y `file` en una sola lista. */
export const collectUploadedFiles = (req: Request): Express.Multer.File[] => {
    const grouped = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
    return [...(grouped.files ?? []), ...(grouped.file ?? [])];
};
