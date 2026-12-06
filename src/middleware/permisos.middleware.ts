// File: backend/src/middleware/permisos.middleware.ts
//
// Autorización por permisos (modules/roles). Va después de "authenticate"
// (funciona con middleware/auth.ts y con middleware/auth.middleware.ts).

import { Request, Response, NextFunction } from 'express';
import { rolesService } from '../modules/roles/roles.service';
import { Permiso } from '../modules/roles/roles.permisos';

declare global {
  namespace Express {
    interface Request {
      /** Permisos efectivos del usuario (los calcula requirePermiso) */
      permisos?: Permiso[];
    }
  }
}

/** Exige que el usuario tenga TODOS los permisos indicados */
export const requirePermiso =
  (...requeridos: Permiso[]) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'No autorizado' });
        return;
      }
      const permisos = await rolesService.permisosDe(req.user);
      req.permisos = permisos;
      if (!requeridos.every((p) => permisos.includes(p))) {
        res.status(403).json({ success: false, message: 'No tienes permiso para realizar esta acción' });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };

/** Calcula los permisos del usuario sin exigir ninguno (para rutas que deciden por sí mismas) */
export const cargarPermisos = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  try {
    req.permisos = await rolesService.permisosDe(req.user);
    next();
  } catch (error) {
    next(error);
  }
};

/** Exige que el usuario tenga AL MENOS UNO de los permisos indicados */
export const requireAlgunPermiso =
  (...alternativas: Permiso[]) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'No autorizado' });
        return;
      }
      const permisos = await rolesService.permisosDe(req.user);
      req.permisos = permisos;
      if (!alternativas.some((p) => permisos.includes(p))) {
        res.status(403).json({ success: false, message: 'No tienes permiso para realizar esta acción' });
        return;
      }
      next();
    } catch (error) {
      next(error);
    }
  };
