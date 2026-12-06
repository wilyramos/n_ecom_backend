// File: backend/src/modules/users/users.service.ts

import { Types } from 'mongoose';
import User, { IUser, UserRole, UserTipoDocumento } from '../../models/User';
import { AppError } from '../../utils/AppError';
import { buildPagination } from '../../utils/pagination';
import {
    IGetUsersQuery,
    IPaginatedUsersResponse,
    ISyncCheckoutProfileInput,
} from './users.interfaces';
import { checkPassword, hashPassword } from '../../utils/auth';
import { textoARegex } from '../../utils/query';
import { rolesService } from '../roles/roles.service';
import Rol from '../roles/roles.model';
import { PERMISOS_POR_DEFECTO, LISTA_PERMISOS, Permiso, RolBase } from '../roles/roles.permisos';
import { IActorEquipo, IAsignacionRol } from './users.interfaces';

export class UsersService {
    static async getAllActive(query: IGetUsersQuery): Promise<IPaginatedUsersResponse> {
        const page = Math.max(1, query.page || 1);
        const limit = Math.min(100, Math.max(1, query.limit || 25));
        const skip = (page - 1) * limit;

        const searchConditions: any = {
            isActive: true,
            deletedAt: null,
        };

        // Texto escapado: un "(" o un patrón costoso ya no rompe ni bloquea la búsqueda
        const nombre = textoARegex(query.nombre);
        const email = textoARegex(query.email);
        const telefono = textoARegex(query.telefono);
        const numeroDocumento = textoARegex(query.numeroDocumento);
        if (nombre) searchConditions.nombre = nombre;
        if (email) searchConditions.email = email;
        if (telefono) searchConditions.telefono = telefono;
        if (numeroDocumento) searchConditions.numeroDocumento = numeroDocumento;

        if (query.tipo === 'equipo') searchConditions.rol = { $ne: 'cliente' };
        if (query.tipo === 'clientes') searchConditions.rol = 'cliente';

        const [totalUsers, users] = await Promise.all([
            User.countDocuments(searchConditions),
            User.find(searchConditions)
                .skip(skip)
                .limit(limit)
                .select('-password')
                .populate('rolPersonalizado', 'nombre rolBase')
                .sort({ createdAt: -1 })
                .lean(),
        ]);

        const pagination = buildPagination(totalUsers, page, limit);

        return {
            data: users as IUser[],
            pagination,
            // Claves anteriores (compatibilidad)
            totalUsers,
            currentPage: page,
            totalPages: pagination.totalPages,
            users: users as IUser[],
        };
    }

    static async findActiveById(id: string): Promise<IUser> {
        if (!Types.ObjectId.isValid(id)) {
            throw new AppError('El formato del ID de usuario es inválido', 400);
        }

        const user = await User.findOne({ _id: id, isActive: true, deletedAt: null })
            .select('-password')
            .lean();

        if (!user) {
            throw new AppError('Usuario no encontrado o dado de baja', 404);
        }

        return user as IUser;
    }

    static async createClientByStaff(data: Partial<IUser>): Promise<IUser> {
        const emailLower = data.email?.toLowerCase();

        const activeUserExists = await User.findOne({ email: emailLower, isActive: true });
        if (activeUserExists) {
            throw new AppError('El correo electrónico ya se encuentra registrado y activo', 400);
        }

        const newUser = new User({
            ...data,
            rol: 'cliente',
            isActive: true,
            deletedAt: null,
        });

        await newUser.save();
        return (await User.findById(newUser._id).select('-password').lean()) as IUser;
    }

    static async updateProfile(id: string, updateData: Partial<IUser>): Promise<IUser> {
        if (updateData.email) {
            const emailExists = await User.findOne({
                email: updateData.email.toLowerCase(),
                _id: { $ne: id },
                isActive: true,
            });
            if (emailExists) {
                throw new AppError('El correo electrónico ya pertenece a otro usuario activo', 400);
            }
        }

        delete updateData.rol;
        delete updateData.password;
        delete updateData.googleId;
        delete updateData.isActive;
        delete updateData.deletedAt;

        const updatedUser = await User.findOneAndUpdate(
            { _id: id, isActive: true },
            { $set: updateData },
            { new: true, runValidators: true }
        ).select('-password');

        if (!updatedUser) {
            throw new AppError('Usuario no encontrado o inactivo', 404);
        }

        return updatedUser;
    }

    /**
     * Sincroniza datos de contacto y documento desde el checkout al perfil del cliente autenticado.
     */
    static async syncCheckoutProfile(userId: string, data: ISyncCheckoutProfileInput): Promise<void> {
        if (!userId || !Types.ObjectId.isValid(userId)) return;

        const updateFields: Partial<IUser> = {};

        if (data.nombre?.trim()) updateFields.nombre = data.nombre.trim();
        if (data.apellidos?.trim()) updateFields.apellidos = data.apellidos.trim();
        if (data.telefono?.trim()) updateFields.telefono = data.telefono.trim();
        if (data.tipoDocumento) updateFields.tipoDocumento = data.tipoDocumento as UserTipoDocumento;
        if (data.numeroDocumento?.trim()) updateFields.numeroDocumento = data.numeroDocumento.trim();

        if (Object.keys(updateFields).length === 0) return;

        await User.updateOne(
            { _id: new Types.ObjectId(userId), isActive: true },
            { $set: updateFields }
        );
    }

    static async updateRole(id: string, newRole: UserRole): Promise<IUser> {
        if (!Types.ObjectId.isValid(id)) {
            throw new AppError('El formato del ID de usuario es inválido', 400);
        }

        const updatedUser = await User.findOneAndUpdate(
            { _id: id, isActive: true },
            { $set: { rol: newRole } },
            { new: true, runValidators: true }
        ).select('-password');

        if (!updatedUser) {
            throw new AppError('Usuario no encontrado, inactivo o ID inválido', 404);
        }

        return updatedUser;
    }

    // ─── EQUIPO (roles y permisos) ───────────────────────────────────────────

    /** Permisos que otorga una asignación (rol personalizado o rol por defecto) */
    private static async permisosDeAsignacion(asignacion: IAsignacionRol): Promise<{ rol: UserRole; rolPersonalizado: Types.ObjectId | null; permisos: Permiso[] }> {
        if (asignacion.rolPersonalizado) {
            if (!Types.ObjectId.isValid(asignacion.rolPersonalizado)) throw new AppError('Rol no válido', 400);
            const rol = await Rol.findById(asignacion.rolPersonalizado).lean();
            if (!rol) throw new AppError('El rol seleccionado no existe', 404);
            return { rol: rol.rolBase, rolPersonalizado: rol._id as Types.ObjectId, permisos: rol.permisos };
        }
        return {
            rol: asignacion.rol,
            rolPersonalizado: null,
            permisos: PERMISOS_POR_DEFECTO[asignacion.rol as RolBase | 'cliente'] ?? [],
        };
    }

    /** Administrador con acceso completo: rol administrador y todos los permisos */
    private static async esAdminCompleto(usuario: { rol?: string; rolPersonalizado?: unknown }): Promise<boolean> {
        if (usuario.rol !== 'administrador') return false;
        const permisos = await rolesService.permisosDe(usuario);
        return LISTA_PERMISOS.every((p) => permisos.includes(p));
    }

    /**
     * Reglas para gestionar a otro miembro del equipo:
     * no a uno mismo y no a alguien con permisos que el actor no tiene.
     */
    static async asegurarPuedeGestionar(actor: IActorEquipo, targetId: string): Promise<IUser> {
        if (!Types.ObjectId.isValid(targetId)) throw new AppError('El formato del ID de usuario es inválido', 400);
        if (String(actor.id) === String(targetId)) {
            throw new AppError('No puedes modificar tu propia cuenta desde la gestión del equipo.', 400);
        }
        const target = await User.findOne({ _id: targetId, isActive: true }).select('-password');
        if (!target) throw new AppError('Usuario no encontrado o inactivo', 404);
        const permisosTarget = await rolesService.permisosDe(target);
        if (permisosTarget.some((p) => !actor.permisos.includes(p))) {
            throw new AppError('No puedes gestionar a un usuario con más permisos que tú.', 403);
        }
        return target;
    }

    /** Asigna rol (o rol personalizado) a un usuario. Pasar a "cliente" lo quita del equipo. */
    static async asignarRol(targetId: string, asignacion: IAsignacionRol, actor: IActorEquipo): Promise<IUser> {
        const target = await this.asegurarPuedeGestionar(actor, targetId);
        const destino = await this.permisosDeAsignacion(asignacion);
        rolesService.asegurarSinEscalada(actor.permisos, destino.permisos);

        // Siempre debe quedar al menos un administrador con acceso completo
        if (await this.esAdminCompleto(target)) {
            const quedaraCompleto = destino.rol === 'administrador' && LISTA_PERMISOS.every((p) => destino.permisos.includes(p));
            if (!quedaraCompleto) {
                const otros = await User.find({ _id: { $ne: target._id }, rol: 'administrador', isActive: true, deletedAt: null })
                    .select('rol rolPersonalizado')
                    .lean();
                const hayOtro = (await Promise.all(otros.map((u) => this.esAdminCompleto(u)))).some(Boolean);
                if (!hayOtro) {
                    throw new AppError('Debe quedar al menos un administrador con acceso completo.', 400);
                }
            }
        }

        target.rol = destino.rol;
        target.rolPersonalizado = destino.rolPersonalizado;
        await target.save();
        return target;
    }

    /** Agrega al equipo una cuenta ya registrada (se busca por correo). No maneja contraseñas. */
    static async agregarAlEquipo(email: string, asignacion: IAsignacionRol, actor: IActorEquipo): Promise<IUser> {
        if (asignacion.rol === 'cliente' && !asignacion.rolPersonalizado) {
            throw new AppError('Elige un rol del equipo.', 400);
        }
        const usuario = await User.findOne({ email: email.trim().toLowerCase(), isActive: true, deletedAt: null }).select('_id rol');
        if (!usuario) {
            throw new AppError('No hay una cuenta activa con ese correo. La persona debe registrarse primero en la tienda.', 404);
        }
        if (usuario.rol !== 'cliente') throw new AppError('Esa cuenta ya es parte del equipo.', 409);
        return this.asignarRol(String(usuario._id), asignacion, actor);
    }

    static async softDeleteUser(id: string): Promise<void> {
        if (!Types.ObjectId.isValid(id)) {
            throw new AppError('El formato del ID de usuario es inválido', 400);
        }

        const result = await User.updateOne(
            { _id: id, isActive: true },
            {
                $set: {
                    isActive: false,
                    deletedAt: new Date(),
                },
            }
        );

        if (result.modifiedCount === 0) {
            throw new AppError('Usuario no encontrado, ID inválido o ya eliminado', 404);
        }
    }

    static async updatePassword(id: string, currentPassword: string, newPassword: string): Promise<void> {
        const user = await User.findOne({ _id: id, isActive: true }).select('+password');

        if (!user) {
            throw new AppError('Usuario no encontrado o inactivo', 404);
        }

        if (user.password) {
            const isPasswordValid = await checkPassword(currentPassword, user.password);
            if (!isPasswordValid) {
                throw new AppError('La contraseña actual es incorrecta', 400);
            }
        }

        user.password = await hashPassword(newPassword);
        await user.save();
    }
}