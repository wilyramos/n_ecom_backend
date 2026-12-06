// File: backend/src/modules/roles/roles.service.ts

import { Types } from 'mongoose';
import Rol, { IRol } from './roles.model';
import User from '../../models/User';
import { AppError } from '../../utils/AppError';
import {
  LISTA_PERMISOS,
  PERMISOS,
  PERMISOS_POR_DEFECTO,
  Permiso,
  ROLES_BASE,
  RolBase,
} from './roles.permisos';
import { ICatalogoPermisos, IRolDTO, IRolInput, IUsuarioConRol } from './roles.interfaces';

const NOMBRES_ROL_BASE: Record<RolBase, string> = {
  administrador: 'Administrador',
  vendedor: 'Vendedor',
  colaborador: 'Colaborador',
};

/** Caché corta de roles personalizados (se lee en cada petición protegida) */
const CACHE_MS = 30_000;
const cache = new Map<string, { rol: Pick<IRol, 'rolBase' | 'permisos'> | null; expira: number }>();

const idDe = (valor: unknown): string | null => {
  if (!valor) return null;
  const id = typeof valor === 'object' && valor !== null && '_id' in valor ? (valor as { _id: unknown })._id : valor;
  const texto = String(id);
  return Types.ObjectId.isValid(texto) ? texto : null;
};

export class RolesService {
  invalidarCache(): void {
    cache.clear();
  }

  private async rolPorId(id: string): Promise<Pick<IRol, 'rolBase' | 'permisos'> | null> {
    const enCache = cache.get(id);
    if (enCache && enCache.expira > Date.now()) return enCache.rol;
    const rol = await Rol.findById(id).select('rolBase permisos').lean<Pick<IRol, 'rolBase' | 'permisos'>>();
    cache.set(id, { rol: rol ?? null, expira: Date.now() + CACHE_MS });
    return rol ?? null;
  }

  /**
   * Permisos efectivos de un usuario: los de su rol personalizado o, si no tiene
   * (o el rol ya no existe), los permisos por defecto de su rol.
   */
  async permisosDe(usuario: IUsuarioConRol | undefined | null): Promise<Permiso[]> {
    if (!usuario?.rol || usuario.rol === 'cliente') return [];
    const rolId = idDe(usuario.rolPersonalizado);
    if (rolId) {
      const rol = await this.rolPorId(rolId);
      if (rol) return rol.permisos.filter((p) => LISTA_PERMISOS.includes(p));
    }
    return PERMISOS_POR_DEFECTO[usuario.rol as RolBase] ?? [];
  }

  /** Lanza 403 si se intenta otorgar permisos que el propio usuario no tiene */
  asegurarSinEscalada(permisosActor: Permiso[], permisosAOtorgar: Permiso[]): void {
    const ajenos = permisosAOtorgar.filter((p) => !permisosActor.includes(p));
    if (ajenos.length > 0) {
      throw new AppError(
        `No puedes otorgar permisos que no tienes: ${ajenos.map((p) => PERMISOS[p].nombre).join(', ')}.`,
        403
      );
    }
  }

  catalogo(): ICatalogoPermisos {
    return {
      permisos: LISTA_PERMISOS.map((clave) => ({ clave, ...PERMISOS[clave] })),
      rolesBase: ROLES_BASE.map((clave) => ({
        clave,
        nombre: NOMBRES_ROL_BASE[clave],
        permisos: PERMISOS_POR_DEFECTO[clave],
      })),
    };
  }

  async listar(): Promise<IRolDTO[]> {
    const [roles, conteos] = await Promise.all([
      Rol.find().sort({ nombre: 1 }).lean(),
      User.aggregate<{ _id: Types.ObjectId; n: number }>([
        { $match: { rolPersonalizado: { $ne: null }, isActive: { $ne: false }, deletedAt: null } },
        { $group: { _id: '$rolPersonalizado', n: { $sum: 1 } } },
      ]),
    ]);
    const porRol = new Map(conteos.map((c) => [String(c._id), c.n]));
    return roles.map((r) => ({
      _id: String(r._id),
      nombre: r.nombre,
      descripcion: r.descripcion ?? '',
      rolBase: r.rolBase,
      permisos: r.permisos,
      usuarios: porRol.get(String(r._id)) ?? 0,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async obtener(id: string): Promise<IRol> {
    if (!Types.ObjectId.isValid(id)) throw new AppError('Rol no válido', 400);
    const rol = await Rol.findById(id);
    if (!rol) throw new AppError('Rol no encontrado', 404);
    return rol;
  }

  private async asegurarNombreLibre(nombre: string, exceptoId?: string): Promise<void> {
    const existe = await Rol.findOne({ nombre: nombre.trim(), ...(exceptoId ? { _id: { $ne: exceptoId } } : {}) })
      .collation({ locale: 'es', strength: 2 })
      .lean();
    if (existe) throw new AppError('Ya existe un rol con ese nombre', 409);
  }

  async crear(input: IRolInput, permisosActor: Permiso[]): Promise<IRol> {
    this.asegurarSinEscalada(permisosActor, input.permisos);
    await this.asegurarNombreLibre(input.nombre);
    const rol = await Rol.create({ ...input, permisos: [...new Set(input.permisos)] });
    this.invalidarCache();
    return rol;
  }

  async actualizar(id: string, input: IRolInput, permisosActor: Permiso[], actorId: string): Promise<IRol> {
    const rol = await this.obtener(id);
    // Se valida lo que se agrega y lo que se quita: no se puede tocar un rol con permisos ajenos
    this.asegurarSinEscalada(permisosActor, [...new Set([...rol.permisos, ...input.permisos])]);
    await this.asegurarNombreLibre(input.nombre, id);

    // Evita quedarse sin acceso: no puedes quitarte "roles.gestionar" editando tu propio rol
    const actor = await User.findById(actorId).select('rolPersonalizado').lean();
    if (String(actor?.rolPersonalizado ?? '') === id && !input.permisos.includes('roles.gestionar')) {
      throw new AppError('No puedes quitar "Gestionar roles" del rol que tú mismo tienes asignado.', 400);
    }

    rol.nombre = input.nombre.trim();
    rol.descripcion = input.descripcion?.trim() ?? '';
    rol.permisos = [...new Set(input.permisos)];

    // Si cambia el rol base, se actualiza el rol de los usuarios que lo tienen asignado
    if (rol.rolBase !== input.rolBase) {
      rol.rolBase = input.rolBase;
      await User.updateMany({ rolPersonalizado: rol._id }, { $set: { rol: input.rolBase } });
    }

    await rol.save();
    this.invalidarCache();
    return rol;
  }

  async eliminar(id: string, permisosActor: Permiso[]): Promise<void> {
    const rol = await this.obtener(id);
    this.asegurarSinEscalada(permisosActor, rol.permisos);
    const enUso = await User.countDocuments({ rolPersonalizado: rol._id, isActive: { $ne: false }, deletedAt: null });
    if (enUso > 0) {
      throw new AppError(`El rol está asignado a ${enUso} usuario(s). Reasígnalos antes de eliminarlo.`, 409);
    }
    await rol.deleteOne();
    this.invalidarCache();
  }
}

export const rolesService = new RolesService();
