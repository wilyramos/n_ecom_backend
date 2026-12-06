// File: backend/src/modules/roles/roles.schema.ts

import { z } from 'zod';
import { LISTA_PERMISOS, ROLES_BASE } from './roles.permisos';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, { message: 'ID no válido' });

const rolBody = z.object({
  nombre: z
    .string()
    .trim()
    .min(3, { message: 'El nombre debe tener al menos 3 caracteres' })
    .max(50, { message: 'El nombre no puede superar 50 caracteres' }),
  descripcion: z.string().trim().max(200, { message: 'La descripción no puede superar 200 caracteres' }).optional(),
  rolBase: z.enum(ROLES_BASE, { message: 'Rol base no válido' }),
  permisos: z.array(z.enum(LISTA_PERMISOS as [string, ...string[]], { message: 'Permiso no válido' })).max(50),
});

export const crearRolSchema = z.object({ body: rolBody });
export const actualizarRolSchema = z.object({ params: z.object({ id: objectId }), body: rolBody });
export const rolIdSchema = z.object({ params: z.object({ id: objectId }) });
