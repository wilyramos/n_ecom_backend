// File: backend/src/modules/resenas/resena.schema.ts

import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, { message: 'ID no válido' });
const urlFoto = z
  .string()
  .trim()
  .url({ message: 'La foto debe ser una URL' })
  .refine((u) => u.startsWith('https://'), { message: 'La foto debe usar https' })
  .max(1000);

const resenaEntrada = z.object({
  autor: z.string().trim().min(1, { message: 'Falta el nombre' }).max(120),
  texto: z.string().trim().max(4000).default(''),
  estrellas: z.number().int().min(1).max(5).default(5),
  fecha: z.coerce.date().optional(),
  foto: urlFoto.optional(),
  respuesta: z.string().trim().max(4000).optional(),
  visible: z.boolean().optional(),
});

export const listarResenasAdminSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    q: z.string().trim().max(100).optional(),
    estrellas: z.coerce.number().int().min(1).max(5).optional(),
    visible: z.enum(['true', 'false']).optional(),
    conTexto: z.enum(['true', 'false']).optional(),
    orden: z.enum(['recientes', 'antiguas', 'estrellas_desc', 'estrellas_asc', 'portada']).default('recientes'),
  }),
});

export const importarResenasSchema = z.object({
  body: z.object({
    resenas: z.array(resenaEntrada).min(1, { message: 'No hay comentarios para importar' }).max(500),
    origen: z.enum(['google', 'manual']).default('google'),
  }),
});

export const actualizarResenaSchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      autor: z.string().trim().min(1).max(120).optional(),
      texto: z.string().trim().max(4000).optional(),
      estrellas: z.number().int().min(1).max(5).optional(),
      fecha: z.coerce.date().optional(),
      foto: urlFoto.or(z.literal('')).optional(),
      respuesta: z.string().trim().max(4000).optional(),
      visible: z.boolean().optional(),
    })
    .refine((b) => Object.keys(b).length > 0, { message: 'No hay cambios' }),
});

export const ordenarResenasSchema = z.object({
  body: z.object({
    ids: z.array(objectId).max(200),
  }),
});

export const resenaIdSchema = z.object({
  params: z.object({ id: objectId }),
});

export type ResenaEntrada = z.infer<typeof resenaEntrada>;
export type FiltrosResenasAdmin = z.infer<typeof listarResenasAdminSchema>['query'];
export type ActualizarResenaInput = z.infer<typeof actualizarResenaSchema>['body'];
