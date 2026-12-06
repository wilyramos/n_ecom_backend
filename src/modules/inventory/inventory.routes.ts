// File: backend/src/modules/inventory/inventory.routes.ts

import express, { Router } from 'express';
import { inventoryController } from './inventory.controller';
import {
  ajustarStockSchema,
  exportarMovimientosSchema,
  exportarStockSchema,
  importarConteoSchema,
  listarMovimientosSchema,
  listarStockSchema,
} from './inventory.schema';
import { validateSchema } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermiso } from '../../middleware/permisos.middleware';

const router = Router();

router.use(authenticate);

// Consulta: "inventario.ver" (por defecto administradores y vendedores)
router.get('/stock', requirePermiso('inventario.ver'), validateSchema(listarStockSchema), inventoryController.listarStock);
router.get(
  '/movimientos',
  requirePermiso('inventario.ver'),
  validateSchema(listarMovimientosSchema),
  inventoryController.listarMovimientos
);

// Exportar CSV: "inventario.ver"
router.get('/stock/exportar', requirePermiso('inventario.ver'), validateSchema(exportarStockSchema), inventoryController.exportarStock);
router.get(
  '/movimientos/exportar',
  requirePermiso('inventario.ver'),
  validateSchema(exportarMovimientosSchema),
  inventoryController.exportarMovimientos
);

// Importar conteo físico (CSV hasta 2 MB): "inventario.ajustar"
router.post(
  '/importar-conteo',
  express.json({ limit: '2mb' }),
  requirePermiso('inventario.ajustar'),
  validateSchema(importarConteoSchema),
  inventoryController.importarConteo
);

// Modificación: "inventario.ajustar" (por defecto, solo administradores)
router.post('/ajustes', requirePermiso('inventario.ajustar'), validateSchema(ajustarStockSchema), inventoryController.ajustarStock);
router.post('/recalcular-totales', requirePermiso('inventario.ajustar'), inventoryController.recalcularTotales);

export default router;
