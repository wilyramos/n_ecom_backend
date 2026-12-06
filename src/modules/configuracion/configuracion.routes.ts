// File: backend/src/modules/configuracion/configuracion.routes.ts

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { configuracionService } from './configuracion.service';
import { validateSchema } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermiso } from '../../middleware/permisos.middleware';
import { CLAVES_METODO_PAGO, MAX_LOGOS_PAGO } from './configuracion.model';

const router = Router();

const actualizarPagosSchema = z.object({
  body: z
    .object({
      mpRecargoPorcentaje: z
        .number({ message: 'El porcentaje debe ser un número' })
        .min(0, { message: 'El porcentaje no puede ser negativo' })
        .max(100, { message: 'El porcentaje no puede superar 100' })
        .optional(),
      mercadopagoHabilitado: z.boolean({ message: 'El interruptor de Mercado Pago debe ser verdadero o falso' }).optional(),
      metodos: z
        .array(
          z.object({
            clave: z.enum(CLAVES_METODO_PAGO, { message: 'Método de pago no válido' }),
            habilitado: z.boolean().optional(),
            nombre: z
              .string()
              .trim()
              .min(2, { message: 'El nombre del método debe tener al menos 2 caracteres' })
              .max(60, { message: 'El nombre del método no puede superar 60 caracteres' })
              .optional(),
            descripcion: z.string().trim().max(140, { message: 'La descripción no puede superar 140 caracteres' }).optional(),
            orden: z.number().int().min(0).max(99).optional(),
          })
        )
        .max(CLAVES_METODO_PAGO.length)
        .optional(),
      logos: z
        .array(
          z.object({
            nombre: z
              .string()
              .trim()
              .min(2, { message: 'El nombre del logo debe tener al menos 2 caracteres' })
              .max(60, { message: 'El nombre del logo no puede superar 60 caracteres' }),
            imagen: z
              .string()
              .trim()
              .max(500)
              // Imagen subida (https) o un logo incluido en la tienda (/payments/...)
              .refine((v) => /^https:\/\/\S+$/.test(v) || /^\/payments\/[\w.-]+$/.test(v), {
                message: 'La imagen del logo no es válida',
              }),
            activo: z.boolean(),
          })
        )
        .max(MAX_LOGOS_PAGO, { message: `Máximo ${MAX_LOGOS_PAGO} logos` })
        .optional(),
    })
    .refine((data) => data.mpRecargoPorcentaje !== undefined || data.mercadopagoHabilitado !== undefined || data.metodos?.length || data.logos !== undefined, {
      message: 'Envía al menos un campo a actualizar',
    }),
  query: z.any().optional(),
  params: z.any().optional(),
});

// Público: el checkout necesita los métodos disponibles y el recargo de Mercado Pago para mostrar el total
router.get('/pagos', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await configuracionService.obtenerConfiguracionPagos();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

// Permiso "configuracion.pagos" (por defecto, solo administradores, como antes)
router.put(
  '/pagos',
  authenticate,
  requirePermiso('configuracion.pagos'),
  validateSchema(actualizarPagosSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await configuracionService.actualizarConfiguracionPagos(req.body);
      res.status(200).json({ success: true, message: 'Configuración de pagos actualizada', data });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
