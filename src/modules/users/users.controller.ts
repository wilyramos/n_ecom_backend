//File: backend/src/modules/users/users.controller.ts

import { Request, Response, NextFunction } from 'express';
import { UsersService } from './users.service';
import User, { UserRole } from '../../models/User';
import { AppError } from '../../utils/AppError';
import { IActorEquipo, IAsignacionRol } from './users.interfaces';

/** Actor a partir de la petición (req.permisos lo calcula requirePermiso/cargarPermisos) */
const actorDe = (req: Request): IActorEquipo => ({ id: String(req.user?._id), permisos: req.permisos ?? [] });

/**
 * Editar o dar de baja: a un cliente lo gestiona un administrador (como antes);
 * a un miembro del equipo, quien tenga "usuarios.gestionar" y no tenga menos permisos que él.
 */
async function asegurarPuedeEditar(req: Request, targetId: string): Promise<void> {
    const target = await User.findById(targetId).select('rol').lean();
    if (!target) throw new AppError('Usuario no encontrado', 404);
    if (target.rol === 'cliente') {
        if (req.user?.rol !== 'administrador') throw new AppError('Solo un administrador puede modificar clientes.', 403);
        return;
    }
    if (!req.permisos?.includes('usuarios.gestionar')) {
        throw new AppError('No tienes permiso para gestionar al equipo.', 403);
    }
    await UsersService.asegurarPuedeGestionar(actorDe(req), targetId);
}

export class UsersController {

    static async getAllUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const page = parseInt(req.query.page as string) || 1;
            const limit = parseInt(req.query.limit as string) || 25;
            const nombre = req.query.nombre as string;
            const email = req.query.email as string;
            const telefono = req.query.telefono as string;
            const numeroDocumento = req.query.numeroDocumento as string;
            const tipo = req.query.tipo === 'equipo' || req.query.tipo === 'clientes' ? req.query.tipo : undefined;

            const result = await UsersService.getAllActive({
                page,
                limit,
                nombre,
                email,
                telefono,
                numeroDocumento,
                tipo,
            });

            res.status(200).json(result);
        } catch (error) {
            next(error);
        }
    }

    static async getUserById(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const { id } = req.params;
            const user = await UsersService.findActiveById(id);
            res.status(200).json(user);
        } catch (error) {
            next(error);
        }
    }

    static async createClient(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const client = await UsersService.createClientByStaff(req.body);
            res.status(201).json({
                message: 'Cliente registrado con éxito',
                userId: client.id
            });
        } catch (error) {
            next(error);
        }
    }

    static async updateMyProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user.id;
            const updatedUser = await UsersService.updateProfile(userId, req.body);
            res.status(200).json({
                message: 'Perfil actualizado correctamente',
                user: updatedUser
            });
        } catch (error) {
            next(error);
        }
    }

    static async changeUserRole(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const { id } = req.params;
            const { rol, rolPersonalizado } = req.body as { rol: UserRole; rolPersonalizado?: string | null };
            // Reglas de equipo: sin escalar permisos, sin tocarse a uno mismo, siempre un admin completo
            const updatedUser = await UsersService.asignarRol(
                id as string,
                { rol, rolPersonalizado } as IAsignacionRol,
                actorDe(req)
            );

            res.status(200).json({
                message: 'Rol de usuario actualizado correctamente',
                user: updatedUser
            });
        } catch (error) {
            next(error);
        }
    }

    /** Agrega al equipo una cuenta registrada (por correo) con un rol */
    static async addToTeam(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const { email, rol, rolPersonalizado } = req.body as { email: string; rol: UserRole; rolPersonalizado?: string | null };
            const user = await UsersService.agregarAlEquipo(email, { rol, rolPersonalizado } as IAsignacionRol, actorDe(req));
            res.status(200).json({ message: 'Usuario agregado al equipo', user });
        } catch (error) {
            next(error);
        }
    }

    static async removeUser(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const { id } = req.params;
            if (String(req.user?._id) === String(id)) throw new AppError('No puedes dar de baja tu propia cuenta.', 400);
            await asegurarPuedeEditar(req, id as string);
            await UsersService.softDeleteUser(id);
            res.status(200).json({ message: 'Usuario eliminado lógicamente de forma correcta' });
        } catch (error) {
            next(error);
        }
    }

    static async changeMyPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
        try {
            const userId = req.user!.id;
            const { currentPassword, newPassword } = req.body;

            await UsersService.updatePassword(userId, currentPassword, newPassword);

            res.status(200).json({
                message: 'Contraseña actualizada correctamente'
            });
        } catch (error) {
            next(error);
        }
    }

    // backend/src/modules/users/users.controller.ts

static async updateUserById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
        const { id } = req.params; // <--- ID del usuario a editar recibido por URL
        await asegurarPuedeEditar(req, id as string);
        const updatedUser = await UsersService.updateProfile(id, req.body);
        res.status(200).json({
            message: 'Usuario actualizado correctamente',
            user: updatedUser
        });
    } catch (error) {
        next(error);
    }
}
}