// File: backend/src/modules/resenas/resena.routes.ts

import { Router, Request, Response, NextFunction } from 'express';
import { validateSchema } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermiso } from '../../middleware/permisos.middleware';
import { ResenaService } from './resena.service';
import {
  actualizarResenaSchema,
  importarResenasSchema,
  listarResenasAdminSchema,
  ordenarResenasSchema,
  resenaIdSchema,
} from './resena.schema';

const router = Router();

type Handler = (req: Request, res: Response) => Promise<void>;
const manejar = (fn: Handler) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch(next);

// ── PÚBLICO (portada) ─────────────────────────────────────────────────────────
router.get(
  '/',
  manejar(async (_req, res) => {
    const data = await ResenaService.listarPublicas();
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ success: true, data });
  })
);

// ── ADMIN: "resenas.gestionar" (por defecto, solo administradores) ────────────
const admin = [authenticate, requirePermiso('resenas.gestionar')];

router.get(
  '/admin',
  ...admin,
  validateSchema(listarResenasAdminSchema),
  manejar(async (req, res) => {
    // validateSchema solo valida: aquí se aplican los valores por defecto y conversiones
    const result = await ResenaService.listarAdmin(listarResenasAdminSchema.shape.query.parse(req.query));
    res.json({ success: true, ...result });
  })
);

router.get(
  '/admin/visibles',
  ...admin,
  manejar(async (_req, res) => {
    const data = await ResenaService.listarVisiblesAdmin();
    res.json({ success: true, data });
  })
);

router.post(
  '/importar',
  ...admin,
  validateSchema(importarResenasSchema),
  manejar(async (req, res) => {
    const body = importarResenasSchema.shape.body.parse(req.body);
    const result = await ResenaService.importar(body.resenas, body.origen);
    res.status(201).json({
      success: true,
      message: `${result.creadas} comentario(s) agregados${result.omitidas ? `, ${result.omitidas} ya existían` : ''}.`,
      data: result,
    });
  })
);

router.put(
  '/orden',
  ...admin,
  validateSchema(ordenarResenasSchema),
  manejar(async (req, res) => {
    await ResenaService.ordenar(ordenarResenasSchema.shape.body.parse(req.body).ids);
    res.json({ success: true, message: 'Orden actualizado.' });
  })
);

router.patch(
  '/:id',
  ...admin,
  validateSchema(actualizarResenaSchema),
  manejar(async (req, res) => {
    const data = await ResenaService.actualizar(req.params.id, actualizarResenaSchema.shape.body.parse(req.body));
    res.json({ success: true, data });
  })
);

router.delete(
  '/:id',
  ...admin,
  validateSchema(resenaIdSchema),
  manejar(async (req, res) => {
    await ResenaService.eliminar(req.params.id);
    res.json({ success: true, message: 'Comentario eliminado.' });
  })
);

export default router;
