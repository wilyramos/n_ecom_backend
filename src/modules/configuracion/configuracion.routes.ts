// File: backend/src/modules/configuracion/configuracion.routes.ts

import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { configuracionService } from './configuracion.service';
import { validateSchema } from '../../middleware/validate.middleware';
import { authenticate, isAdmin } from '../../middleware/auth.middleware';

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
    })
    .refine((data) => data.mpRecargoPorcentaje !== undefined || data.mercadopagoHabilitado !== undefined, {
      message: 'Envía al menos un campo a actualizar',
    }),
  query: z.any().optional(),
  params: z.any().optional(),
});

// Público: el checkout necesita saber si Mercado Pago está disponible y el porcentaje para mostrar el total
router.get('/pagos', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await configuracionService.obtenerConfiguracionPagos();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

// Solo administrador
router.put(
  '/pagos',
  authenticate,
  isAdmin,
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
