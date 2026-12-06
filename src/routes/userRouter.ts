import { Router } from 'express';
import { authenticate, isAdminOrVendedor, isAdmin } from '../middleware/auth';
import { UserController } from '../controllers/UserController';
import { UsersController } from '../modules/users/users.controller';
import { UsersService } from '../modules/users/users.service';
import { requirePermiso } from '../middleware/permisos.middleware';

const router = Router();

// Listar usuarios (admin y vendedor)
router.get(
    '/',
    authenticate,
    isAdminOrVendedor,
    UserController.getAllUsers
);

// listar getAllClients
router.get(
    '/clients',
    authenticate,
    isAdminOrVendedor,
    UserController.getAllClients
);

// Actualizar rol: mismas reglas de equipo que /api/users/v2/:id/role (permisos, sin escalada)
router.put(
    '/:id/role',
    authenticate,
    requirePermiso('usuarios.gestionar'),
    UsersController.changeUserRole
);

// Actualizar contraseña de otro usuario: solo quien gestiona el equipo y nunca a alguien con más permisos
router.put(
    '/:id/password',
    authenticate,
    requirePermiso('usuarios.gestionar'),
    async (req, res, next) => {
        try {
            await UsersService.asegurarPuedeGestionar(
                { id: String(req.user?._id), permisos: req.permisos ?? [] },
                req.params.id as string
            );
            next();
        } catch (error) {
            next(error);
        }
    },
    UserController.updateUserPassword
);

// TODO: Habilitar actualización de perfil por parte del usuario autenticado
// router.delete('/:id', authenticate, isAdmin, UserController.deleteUser);

export default router;
