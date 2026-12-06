import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { UsersController } from './users.controller';
import { handleInputErrors } from '../../middleware/validation';
import { authenticate, isAdminOrVendedor } from '../../middleware/auth';
import { cargarPermisos, requirePermiso } from '../../middleware/permisos.middleware';

const router = Router();

router.get('/',
    authenticate,
    isAdminOrVendedor,
    query('page').optional().isInt({ min: 1 }).withMessage('Página inválida'),
    query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Límite inválido'),
    handleInputErrors,
    UsersController.getAllUsers
);

router.post('/clients',
    authenticate,
    isAdminOrVendedor,
    body('email').isEmail().withMessage('El correo electrónico provisto no es válido'),
    body('nombre').notEmpty().withMessage('El nombre es un campo requerido'),
    body('tipoDocumento').optional().isIn(['DNI', 'RUC', 'CE']).withMessage('Tipo de documento no soportado'),
    body('numeroDocumento').optional().notEmpty().withMessage('El número de documento no puede estar vacío'),
    handleInputErrors,
    UsersController.createClient
);

router.put('/profile/update',
    authenticate,
    body('nombre').optional().notEmpty().withMessage('El nombre no puede quedar vacío'),
    body('apellidos').optional().isString(),
    body('telefono').optional().isString(),
    handleInputErrors,
    UsersController.updateMyProfile
);

router.put('/profile/change-password',
    authenticate,
    body('currentPassword').notEmpty().withMessage('La contraseña actual es requerida'),
    body('newPassword').isLength({ min: 6 }).withMessage('La nueva contraseña debe tener al menos 6 caracteres'),
    handleInputErrors,
    UsersController.changeMyPassword
);


router.get('/:id',
    authenticate,
    isAdminOrVendedor,
    param('id').isMongoId().withMessage('El formato del ID de usuario es inválido'),
    handleInputErrors,
    UsersController.getUserById
);

// Agregar al equipo una cuenta ya registrada
router.post('/equipo',
    authenticate,
    requirePermiso('usuarios.gestionar'),
    body('email').isEmail().withMessage('El correo electrónico provisto no es válido'),
    body('rol').isIn(['administrador', 'vendedor', 'colaborador']).withMessage('El rol proporcionado no es válido'),
    body('rolPersonalizado').optional({ nullable: true }).isMongoId().withMessage('El rol personalizado no es válido'),
    handleInputErrors,
    UsersController.addToTeam
);

router.put('/:id',
    authenticate,
    // Clientes: solo administradores (como antes). Equipo: permiso "usuarios.gestionar" (se valida en el controlador)
    cargarPermisos,
    param('id').isMongoId().withMessage('El formato del ID de usuario es inválido'),
    body('nombre').optional().notEmpty().withMessage('El nombre no puede quedar vacío'),
    body('apellidos').optional().isString(),
    body('telefono').optional().isString(),
    handleInputErrors,
    UsersController.updateUserById
);

router.put('/:id/role',
    authenticate,
    requirePermiso('usuarios.gestionar'),
    param('id').isMongoId().withMessage('El formato del ID de usuario es inválido'),
    body('rol').isIn(['cliente', 'administrador', 'vendedor', 'colaborador']).withMessage('El rol proporcionado no es válido'),
    body('rolPersonalizado').optional({ nullable: true }).isMongoId().withMessage('El rol personalizado no es válido'),
    handleInputErrors,
    UsersController.changeUserRole
);

router.delete('/:id',
    authenticate,
    // Clientes: solo administradores (como antes). Equipo: permiso "usuarios.gestionar" (se valida en el controlador)
    cargarPermisos,
    param('id').isMongoId().withMessage('El formato del ID de usuario es inválido'),
    handleInputErrors,
    UsersController.removeUser
);


export default router;