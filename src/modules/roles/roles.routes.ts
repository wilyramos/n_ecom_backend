// File: backend/src/modules/roles/roles.routes.ts

import { Router } from 'express';
import { rolesController } from './roles.controller';
import { actualizarRolSchema, crearRolSchema, rolIdSchema } from './roles.schema';
import { validateSchema } from '../../middleware/validate.middleware';
import { authenticate, isInternalStaff } from '../../middleware/auth.middleware';
import { requireAlgunPermiso, requirePermiso } from '../../middleware/permisos.middleware';

const router = Router();

router.use(authenticate);

// Cualquier miembro del equipo puede consultar sus propios permisos y el catálogo
router.get('/mis-permisos', isInternalStaff, rolesController.misPermisos);
router.get('/catalogo', isInternalStaff, rolesController.catalogo);

// Listado: lo necesitan quienes gestionan roles o asignan roles al equipo
router.get('/', requireAlgunPermiso('roles.gestionar', 'usuarios.gestionar'), rolesController.listar);

router.post('/', requirePermiso('roles.gestionar'), validateSchema(crearRolSchema), rolesController.crear);
router.put('/:id', requirePermiso('roles.gestionar'), validateSchema(actualizarRolSchema), rolesController.actualizar);
router.delete('/:id', requirePermiso('roles.gestionar'), validateSchema(rolIdSchema), rolesController.eliminar);

export default router;
