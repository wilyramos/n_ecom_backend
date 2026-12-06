// File: backend/src/modules/inventory/inventory.schema.ts

import { z } from 'zod';
import { TipoMovimiento } from './inventory.model';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const objectId = (mensaje = 'ID no válido') => z.string().regex(objectIdRegex, { message: mensaje });
const fecha = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Fecha no válida (YYYY-MM-DD)' })
  .optional();

export const listarStockSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    search: z.string().trim().max(100).optional(),
    categoria: objectId('Categoría no válida').optional(),
    estado: z.enum(['agotado', 'bajo', 'disponible']).optional(),
    umbral: z.coerce.number().int().min(0).max(1000).default(5),
    orden: z.enum(['stock_asc', 'stock_desc', 'nombre', 'valor_desc']).default('stock_asc'),
    inactivos: z.enum(['true', 'false']).default('false'),
  }),
});

export const listarMovimientosSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    productoId: objectId('Producto no válido').optional(),
    varianteId: objectId('Variante no válida').optional(),
    tipo: z.enum(Object.values(TipoMovimiento) as [string, ...string[]]).optional(),
    dateFrom: fecha,
    dateTo: fecha,
    search: z.string().trim().max(100).optional(),
  }),
});

/** Exportar: mismos filtros que los listados, sin paginación */
export const exportarStockSchema = z.object({ query: listarStockSchema.shape.query.omit({ page: true, limit: true }) });
export const exportarMovimientosSchema = z.object({
  query: listarMovimientosSchema.shape.query.omit({ page: true, limit: true }),
});

export const importarConteoSchema = z.object({
  body: z.object({
    csv: z.string().min(1, { message: 'El archivo está vacío' }).max(2_000_000, { message: 'El archivo supera 2 MB' }),
    modo: z.enum(['previsualizar', 'aplicar']),
    motivo: z
      .string()
      .trim()
      .min(3, { message: 'Indica el motivo del conteo' })
      .max(200, { message: 'El motivo no puede superar 200 caracteres' }),
  }),
});

export const ajustarStockSchema = z.object({
  body: z
    .object({
      productoId: objectId('Producto no válido'),
      varianteId: objectId('Variante no válida').optional(),
      tipo: z.enum(['entrada', 'salida', 'conteo'], { message: 'Tipo de ajuste no válido' }),
      cantidad: z
        .number({ message: 'La cantidad debe ser un número' })
        .int({ message: 'La cantidad debe ser un número entero' })
        .min(0, { message: 'La cantidad no puede ser negativa' })
        .max(100000, { message: 'Cantidad demasiado grande' }),
      motivo: z
        .string()
        .trim()
        .min(3, { message: 'Indica el motivo del ajuste' })
        .max(300, { message: 'El motivo no puede superar 300 caracteres' }),
    })
    .refine((d) => d.tipo === 'conteo' || d.cantidad > 0, {
      message: 'La cantidad debe ser mayor a 0',
      path: ['cantidad'],
    }),
});
