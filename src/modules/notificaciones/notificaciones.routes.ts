// File: backend/src/modules/notificaciones/notificaciones.routes.ts

import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, isAdminOrVendedor } from '../../middleware/auth.middleware';
import { cargarPermisos } from '../../middleware/permisos.middleware';
import { NotificacionesService } from './notificaciones.service';

const router = Router();

/**
 * GET /api/notificaciones
 * Lo que necesita atención en el panel. Las alertas de stock solo se incluyen
 * si el usuario tiene "inventario.ver".
 */
router.get(
  '/',
  authenticate,
  isAdminOrVendedor,
  cargarPermisos,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await NotificacionesService.listar(req.permisos ?? []);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
