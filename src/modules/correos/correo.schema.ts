// File: backend/src/modules/correos/correo.schema.ts

import { z } from 'zod';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, { message: 'ID no válido' });
const url = z
  .string()
  .trim()
  .max(500)
  .refine((u) => u === '' || u.startsWith('/') || /^https:\/\//i.test(u), {
    message: 'El enlace debe empezar con / o https://',
  });

/** Contenido del correo (sirve para guardar y para la vista previa) */
export const contenidoCorreo = z.object({
  nombre: z.string().trim().max(120).default(''),
  asunto: z.string().trim().max(150).default(''),
  preheader: z.string().trim().max(200).optional(),
  etiqueta: z.string().trim().max(60).optional(),
  titulo: z.string().trim().max(150).default(''),
  imagenUrl: z
    .string()
    .trim()
    .refine((u) => u === '' || /^https:\/\//i.test(u), { message: 'La imagen debe ser un enlace https://' })
    .optional(),
  mensaje: z.string().max(20000).optional(),
  productos: z.array(objectId).max(6, { message: 'Máximo 6 productos' }).default([]),
  cupon: z.object({ codigo: z.string().trim().max(40), texto: z.string().trim().max(160).optional() }).optional(),
  boton: z.object({ texto: z.string().trim().max(40), url }).optional(),
});

export type ContenidoCorreo = z.infer<typeof contenidoCorreo>;

/** Para guardar se exigen los campos mínimos */
export const guardarCorreoSchema = z.object({
  body: contenidoCorreo.extend({
    nombre: z.string().trim().min(1, { message: 'Ponle un nombre interno' }).max(120),
    asunto: z.string().trim().min(1, { message: 'Escribe el asunto' }).max(150),
    titulo: z.string().trim().min(1, { message: 'Escribe el título' }).max(150),
  }),
});

export const correoIdSchema = z.object({ params: z.object({ id: objectId }) });
export const vistaPreviaSchema = z.object({ body: contenidoCorreo });
