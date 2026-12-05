// File: backend/src/modules/clientes/clientes.controller.ts

import { Request, Response, NextFunction } from 'express';
import { clientesService } from './clientes.service';
import { detalleClienteSchema, exportarClientesSchema, listarClientesSchema } from './clientes.schema';

// validateSchema ya validó la petición; aquí se vuelve a parsear para obtener los valores con sus defaults
// (en Express 5 req.query es de solo lectura y no se puede reemplazar en el middleware)

export class ClientesController {
  listar = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = listarClientesSchema.shape.query.parse(req.query);
      const result = await clientesService.listar(q);
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  exportar = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = exportarClientesSchema.shape.query.parse(req.query);
      const csv = await clientesService.exportarCsv(q);
      const fecha = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="clientes-${fecha}.csv"`);
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  };

  detalle = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email } = detalleClienteSchema.shape.query.parse(req.query);
      const data = await clientesService.detalle(email);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  };
}

export const clientesController = new ClientesController();
