// File: backend/src/modules/clientes/clientes.schema.ts

import { z } from 'zod';

const filtrosBase = {
  search: z.string().trim().max(100).optional(),
  tipo: z.enum(['registrado', 'invitado']).optional(),
  segmento: z.enum(['con_compras', 'sin_compras', 'recurrentes']).optional(),
  orden: z.enum(['reciente', 'gasto_desc', 'pedidos_desc', 'nombre']).default('reciente'),
};

export const listarClientesSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    ...filtrosBase,
  }),
});

export const exportarClientesSchema = z.object({
  query: z.object(filtrosBase),
});

export const detalleClienteSchema = z.object({
  query: z.object({
    email: z.string().trim().toLowerCase().email({ message: 'Correo no válido' }),
  }),
});
