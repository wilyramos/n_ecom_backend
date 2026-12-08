// File: backend/src/modules/correos/correo.routes.ts
//
// Correos de marketing: borradores, vista previa y envío de prueba al propio usuario.
// Permiso "correos.gestionar" (por defecto, solo administradores).

import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermiso } from '../../middleware/permisos.middleware';
import { validateSchema } from '../../middleware/validate.middleware';
import { AppError } from '../../utils/AppError';
import { resend } from '../../config/resend';
import Correo from './correo.model';
import { renderCorreo } from './correo.render';
import { correoIdSchema, guardarCorreoSchema, vistaPreviaSchema } from './correo.schema';

const FROM_EMAIL = 'neoshop <no-reply@neoshopimportaciones.com>';

const router = Router();
type Handler = (req: Request, res: Response) => Promise<void>;
const manejar = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

router.use(authenticate, requirePermiso('correos.gestionar'));

// Pruebas: evita mandar correos en bucle por error
const limitarPruebas = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Demasiados envíos de prueba. Espera unos minutos.' },
});

router.get(
  '/',
  manejar(async (_req, res) => {
    const data = await Correo.find()
      .sort({ updatedAt: -1 })
      .limit(200)
      .select('nombre asunto estado ultimaPruebaAt updatedAt createdAt')
      .lean();
    res.json({ success: true, data });
  })
);

/** HTML del correo sin guardarlo (vista previa en vivo del panel) */
router.post(
  '/vista-previa',
  validateSchema(vistaPreviaSchema),
  manejar(async (req, res) => {
    const contenido = vistaPreviaSchema.shape.body.parse(req.body);
    res.json({ success: true, data: { html: await renderCorreo(contenido) } });
  })
);

/** Envía el contenido actual (guardado o no) al correo del usuario que lo pide */
router.post(
  '/prueba',
  limitarPruebas,
  validateSchema(guardarCorreoSchema),
  manejar(async (req, res) => {
    const contenido = guardarCorreoSchema.shape.body.parse(req.body);
    const destino = (req.user as { email?: string } | undefined)?.email;
    if (!destino) throw new AppError('Tu usuario no tiene un correo registrado.', 400);

    const html = await renderCorreo(contenido);
    const { error } = await resend.emails.send({
      from: FROM_EMAIL,
      to: destino,
      subject: `[Prueba] ${contenido.asunto}`,
      html,
    });
    if (error) throw new AppError(`No se pudo enviar la prueba: ${error.message}`, 502);

    const id = typeof req.query.id === 'string' && /^[0-9a-fA-F]{24}$/.test(req.query.id) ? req.query.id : null;
    if (id) await Correo.updateOne({ _id: id }, { $set: { ultimaPruebaAt: new Date() } });

    res.json({ success: true, message: `Prueba enviada a ${destino}.` });
  })
);

router.get(
  '/:id',
  validateSchema(correoIdSchema),
  manejar(async (req, res) => {
    const data = await Correo.findById(req.params.id).lean();
    if (!data) throw new AppError('Correo no encontrado', 404);
    res.json({ success: true, data });
  })
);

router.post(
  '/',
  validateSchema(guardarCorreoSchema),
  manejar(async (req, res) => {
    const contenido = guardarCorreoSchema.shape.body.parse(req.body);
    const data = await Correo.create({ ...contenido, creadoPor: (req.user as { _id?: unknown } | undefined)?._id });
    res.status(201).json({ success: true, message: 'Correo guardado.', data });
  })
);

router.put(
  '/:id',
  validateSchema(correoIdSchema),
  validateSchema(guardarCorreoSchema),
  manejar(async (req, res) => {
    const contenido = guardarCorreoSchema.shape.body.parse(req.body);
    // Campos opcionales vacíos se borran
    const $unset: Record<string, ''> = {};
    for (const k of ['preheader', 'etiqueta', 'imagenUrl', 'mensaje', 'cupon', 'boton'] as const) {
      const v = contenido[k] as unknown;
      if (v === undefined || v === '' || (typeof v === 'object' && v !== null && !Object.values(v).some(Boolean))) {
        $unset[k] = '';
        delete (contenido as Record<string, unknown>)[k];
      }
    }
    const data = await Correo.findByIdAndUpdate(
      req.params.id,
      { $set: contenido, ...(Object.keys($unset).length ? { $unset } : {}) },
      { new: true, runValidators: true }
    ).lean();
    if (!data) throw new AppError('Correo no encontrado', 404);
    res.json({ success: true, message: 'Cambios guardados.', data });
  })
);

router.delete(
  '/:id',
  validateSchema(correoIdSchema),
  manejar(async (req, res) => {
    const data = await Correo.findByIdAndDelete(req.params.id);
    if (!data) throw new AppError('Correo no encontrado', 404);
    res.json({ success: true, message: 'Correo eliminado.' });
  })
);

export default router;
