// File: backend/src/modules/roles/roles.permisos.ts
//
// Catálogo de permisos. Solo se listan los permisos que el backend realmente
// aplica (requirePermiso): el resto de pantallas sigue controlado por el "rol"
// base del usuario, igual que antes.

export const PERMISOS = {
  'configuracion.pagos': {
    grupo: 'Configuración',
    nombre: 'Configurar pagos',
    descripcion: 'Métodos de pago del checkout, logos de medios de pago y recargo de Mercado Pago.',
  },
  'roles.gestionar': {
    grupo: 'Equipo',
    nombre: 'Gestionar roles',
    descripcion: 'Crear, editar y eliminar roles personalizados.',
  },
  'usuarios.gestionar': {
    grupo: 'Equipo',
    nombre: 'Gestionar el equipo',
    descripcion: 'Agregar o quitar miembros del equipo, editar sus datos y asignarles un rol.',
  },
  'clientes.ver': {
    grupo: 'Clientes',
    nombre: 'Ver clientes',
    descripcion: 'Listado y ficha de clientes.',
  },
  'clientes.exportar': {
    grupo: 'Clientes',
    nombre: 'Exportar clientes',
    descripcion: 'Descargar el listado de clientes en CSV (datos personales).',
  },
  'productos.exportar': {
    grupo: 'Productos',
    nombre: 'Exportar productos',
    descripcion: 'Descargar el catálogo (productos, variantes, precios y stock) en CSV.',
  },
  'productos.importar': {
    grupo: 'Productos',
    nombre: 'Importar productos',
    descripcion: 'Actualizar precios, costos y estado de productos desde un CSV.',
  },
  'pedidos.exportar': {
    grupo: 'Pedidos',
    nombre: 'Exportar pedidos',
    descripcion: 'Descargar pedidos en CSV (incluye datos de clientes).',
  },
  'pedidos.devoluciones': {
    grupo: 'Pedidos',
    nombre: 'Registrar devoluciones',
    descripcion: 'Devolver productos de un pedido, reponer stock y registrar reembolsos.',
  },
  'inventario.ver': {
    grupo: 'Inventario',
    nombre: 'Ver inventario',
    descripcion: 'Stock y movimientos (kardex).',
  },
  'inventario.ajustar': {
    grupo: 'Inventario',
    nombre: 'Ajustar stock',
    descripcion: 'Entradas, salidas, conteos y recálculo de totales.',
  },
  'resenas.gestionar': {
    grupo: 'Página principal',
    nombre: 'Comentarios de Google',
    descripcion: 'Importar comentarios de Google y elegir cuáles se muestran en la portada.',
  },
  'correos.gestionar': {
    grupo: 'Marketing',
    nombre: 'Correos de marketing',
    descripcion: 'Crear correos, ver su vista previa y enviarse pruebas.',
  },
} as const;

export type Permiso = keyof typeof PERMISOS;
export const LISTA_PERMISOS = Object.keys(PERMISOS) as Permiso[];

/** Roles base del sistema que pueden tener acceso al panel */
export const ROLES_BASE = ['administrador', 'vendedor', 'colaborador'] as const;
export type RolBase = (typeof ROLES_BASE)[number];

/**
 * Permisos por defecto de cada rol (usuarios sin rol personalizado).
 * Reproducen exactamente lo que cada rol podía hacer antes de existir los permisos.
 */
export const PERMISOS_POR_DEFECTO: Record<RolBase | 'cliente', Permiso[]> = {
  administrador: [...LISTA_PERMISOS],
  vendedor: ['clientes.ver', 'inventario.ver'],
  colaborador: [],
  cliente: [],
};

export const esPermiso = (valor: string): valor is Permiso => valor in PERMISOS;
