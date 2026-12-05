// File: backend/src/modules/clientes/clientes.routes.ts

import { Router } from 'express';
import { clientesController } from './clientes.controller';
import { detalleClienteSchema, exportarClientesSchema, listarClientesSchema } from './clientes.schema';
import { validateSchema } from '../../middleware/validate.middleware';
import { authenticate, isAdmin, isAdminOrVendedor } from '../../middleware/auth.middleware';

const router = Router();

router.use(authenticate);

router.get('/', isAdminOrVendedor, validateSchema(listarClientesSchema), clientesController.listar);
// Por correo en query (los correos pueden tener caracteres que no van bien en la ruta)
router.get('/detalle', isAdminOrVendedor, validateSchema(detalleClienteSchema), clientesController.detalle);
// Exportar datos personales en bloque: solo administradores
router.get('/exportar', isAdmin, validateSchema(exportarClientesSchema), clientesController.exportar);

export default router;
