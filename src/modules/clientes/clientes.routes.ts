// File: backend/src/modules/clientes/clientes.routes.ts

import { Router } from 'express';
import { clientesController } from './clientes.controller';
import { detalleClienteSchema, exportarClientesSchema, listarClientesSchema } from './clientes.schema';
import { validateSchema } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { requirePermiso } from '../../middleware/permisos.middleware';

const router = Router();

router.use(authenticate);

// "clientes.ver" (por defecto administradores y vendedores)
router.get('/', requirePermiso('clientes.ver'), validateSchema(listarClientesSchema), clientesController.listar);
// Por correo en query (los correos pueden tener caracteres que no van bien en la ruta)
router.get('/detalle', requirePermiso('clientes.ver'), validateSchema(detalleClienteSchema), clientesController.detalle);
// Exportar datos personales en bloque: "clientes.exportar" (por defecto, solo administradores)
router.get('/exportar', requirePermiso('clientes.exportar'), validateSchema(exportarClientesSchema), clientesController.exportar);

export default router;
