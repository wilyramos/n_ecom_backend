// File: backend/src/modules/inventory/inventory.routes.ts

import { Router } from 'express';
import { inventoryController } from './inventory.controller';
import { ajustarStockSchema, listarMovimientosSchema, listarStockSchema } from './inventory.schema';
import { validateSchema } from '../../middleware/validate.middleware';
import { authenticate, isAdmin, isAdminOrVendedor } from '../../middleware/auth.middleware';

const router = Router();

router.use(authenticate);

// Consulta: administradores y vendedores
router.get('/stock', isAdminOrVendedor, validateSchema(listarStockSchema), inventoryController.listarStock);
router.get(
  '/movimientos',
  isAdminOrVendedor,
  validateSchema(listarMovimientosSchema),
  inventoryController.listarMovimientos
);

// Modificación: solo administradores
router.post('/ajustes', isAdmin, validateSchema(ajustarStockSchema), inventoryController.ajustarStock);
router.post('/recalcular-totales', isAdmin, inventoryController.recalcularTotales);

export default router;
