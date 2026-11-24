// File: backend/src/modules/media/media.schema.ts
// Esquemas Zod (v4) de entrada del módulo de medios.

import { z } from 'zod';
import { MEDIA_FOLDERS, MEDIA_KINDS, MEDIA_LIMITS } from './media.constants';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'ID inválido');

export const mediaIdParamSchema = z.object({
    id: objectId,
});

export const listMediaQuerySchema = z.object({
    kind: z.enum(MEDIA_KINDS).optional(),
    folder: z.enum(MEDIA_FOLDERS).optional(),
    q: z.string().trim().max(100).optional(),
    sort: z.enum(['newest', 'oldest', 'name', 'size']).default('newest'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce
        .number()
        .int()
        .min(1)
        .max(MEDIA_LIMITS.maxPageSize)
        .default(MEDIA_LIMITS.defaultPageSize),
});

export const uploadMediaBodySchema = z.object({
    folder: z.enum(MEDIA_FOLDERS).default('general'),
    title: z.string().trim().max(200).optional(),
    alt: z.string().trim().max(300).optional(),
});

export const updateMediaBodySchema = z
    .object({
        title: z.string().trim().min(1).max(200).optional(),
        alt: z.string().trim().max(300).optional(),
    })
    .refine((data) => data.title !== undefined || data.alt !== undefined, {
        message: 'Nada que actualizar',
    });

export type ListMediaQuery = z.infer<typeof listMediaQuerySchema>;
export type UploadMediaBody = z.infer<typeof uploadMediaBodySchema>;
export type UpdateMediaBody = z.infer<typeof updateMediaBodySchema>;
