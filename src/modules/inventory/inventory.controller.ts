// File: backend/src/modules/inventory/inventory.controller.ts

import { Request, Response, NextFunction } from 'express';
import { InventoryService } from './inventory.service';
import {
  ajustarStockSchema,
  exportarMovimientosSchema,
  exportarStockSchema,
  importarConteoSchema,
  listarMovimientosSchema,
  listarStockSchema,
} from './inventory.schema';
import { exportarMovimientosCsv, exportarStockCsv, importarConteoCsv } from './inventory.csv';

const fechaArchivo = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' });

const enviarCsv = (res: Response, nombre: string, csv: string) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${nombre}-${fechaArchivo()}.csv"`);
  res.status(200).send(csv);
};
import { TipoMovimiento } from './inventory.model';

// validateSchema ya validó la petición; aquí se vuelve a parsear para obtener los valores con sus defaults
// (en Express 5 req.query es de solo lectura y no se puede reemplazar en el middleware)

export class InventoryController {
  listarStock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = listarStockSchema.shape.query.parse(req.query);
      const result = await InventoryService.listarStock({
        page: q.page,
        limit: q.limit,
        search: q.search,
        categoria: q.categoria,
        estado: q.estado,
        umbral: q.umbral,
        orden: q.orden,
        incluirInactivos: q.inactivos === 'true',
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  listarMovimientos = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = listarMovimientosSchema.shape.query.parse(req.query);
      const result = await InventoryService.listarMovimientos({
        ...q,
        tipo: q.tipo as TipoMovimiento | undefined,
      });
      res.status(200).json({ success: true, ...result });
    } catch (error) {
      next(error);
    }
  };

  ajustarStock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = ajustarStockSchema.shape.body.parse(req.body);
      const resultado = await InventoryService.ajustarStock({
        ...body,
        usuarioId: req.user?._id as string | undefined,
      });
      res.status(200).json({
        success: true,
        data: resultado,
        message:
          resultado.cantidad === 0
            ? 'El stock ya coincidía: no se registró ningún cambio'
            : `Stock actualizado: ${resultado.stockAnterior} → ${resultado.stockActual}`,
      });
    } catch (error) {
      next(error);
    }
  };

  exportarStock = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = exportarStockSchema.shape.query.parse(req.query);
      const csv = await exportarStockCsv({
        search: q.search,
        categoria: q.categoria,
        estado: q.estado,
        umbral: q.umbral,
        orden: q.orden,
        incluirInactivos: q.inactivos === 'true',
      });
      enviarCsv(res, 'inventario', csv);
    } catch (error) {
      next(error);
    }
  };

  exportarMovimientos = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const q = exportarMovimientosSchema.shape.query.parse(req.query);
      const csv = await exportarMovimientosCsv({ ...q, tipo: q.tipo as TipoMovimiento | undefined });
      enviarCsv(res, 'kardex', csv);
    } catch (error) {
      next(error);
    }
  };

  importarConteo = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const body = importarConteoSchema.shape.body.parse(req.body);
      const data = await importarConteoCsv({ ...body, usuarioId: req.user?._id ? String(req.user._id) : undefined });
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  };

  recalcularTotales = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const resultado = await InventoryService.recalcularStockTotal();
      res.status(200).json({
        success: true,
        data: resultado,
        message: resultado.corregidos
          ? `Se corrigió el stock total de ${resultado.corregidos} producto(s)`
          : 'Todos los totales ya estaban cuadrados',
      });
    } catch (error) {
      next(error);
    }
  };
}

export const inventoryController = new InventoryController();
