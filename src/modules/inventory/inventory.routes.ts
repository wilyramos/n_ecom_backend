// File: backend/src/modules/inventory/inventory.routes.ts

import { Router } from 'express';
import { inventoryController } from './inventory.controller';
import { ajustarStockSchema, listarMovimientosSchema, listarStockSchema } from './inventory.schema';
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

// Modificación: "inventario.ajustar" (por defecto, solo administradores)
router.post('/ajustes', requirePermiso('inventario.ajustar'), validateSchema(ajustarStockSchema), inventoryController.ajustarStock);
router.post('/recalcular-totales', requirePermiso('inventario.ajustar'), inventoryController.recalcularTotales);

export default router;
