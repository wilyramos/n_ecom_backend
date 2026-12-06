// File: backend/src/modules/roles/roles.controller.ts

import { Request, Response, NextFunction } from 'express';
import { rolesService } from './roles.service';
import { crearRolSchema, actualizarRolSchema } from './roles.schema';
import { Permiso } from './roles.permisos';

export class RolesController {
  catalogo = async (_req: Request, res: Response): Promise<void> => {
    res.status(200).json({ success: true, data: rolesService.catalogo() });
  };

  /** Permisos efectivos del usuario autenticado (el panel los usa para mostrar u ocultar opciones) */
  misPermisos = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const permisos = await rolesService.permisosDe(req.user);
      res.status(200).json({ success: true, data: { rol: req.user?.rol ?? null, permisos } });
    } catch (error) {
      next(error);
    }
  };

  listar = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      res.status(200).json({ success: true, data: await rolesService.listar() });
    } catch (error) {
      next(error);
    }
  };

  crear = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = crearRolSchema.shape.body.parse(req.body);
      const rol = await rolesService.crear(
        { ...body, permisos: body.permisos as Permiso[] },
        req.permisos ?? []
      );
      res.status(201).json({ success: true, data: rol, message: 'Rol creado' });
    } catch (error) {
      next(error);
    }
  };

  actualizar = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = actualizarRolSchema.shape.body.parse(req.body);
      const rol = await rolesService.actualizar(
        req.params.id as string,
        { ...body, permisos: body.permisos as Permiso[] },
        req.permisos ?? [],
        String(req.user?._id)
      );
      res.status(200).json({ success: true, data: rol, message: 'Rol actualizado' });
    } catch (error) {
      next(error);
    }
  };

  eliminar = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      await rolesService.eliminar(req.params.id as string, req.permisos ?? []);
      res.status(200).json({ success: true, message: 'Rol eliminado' });
    } catch (error) {
      next(error);
    }
  };
}

export const rolesController = new RolesController();
