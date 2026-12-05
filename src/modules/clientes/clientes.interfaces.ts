// File: backend/src/modules/clientes/clientes.interfaces.ts

import { IPaginatedResponse } from '../../utils/pagination';

// ─── Listado ─────────────────────────────────────────────────────────────────

export type TipoCliente = 'registrado' | 'invitado';
export type SegmentoCliente = 'con_compras' | 'sin_compras' | 'recurrentes';
export type OrdenClientes = 'reciente' | 'gasto_desc' | 'pedidos_desc' | 'nombre';

export interface IFiltrosClientes {
  page: number;
  limit: number;
  search?: string;
  tipo?: TipoCliente;
  segmento?: SegmentoCliente;
  orden: OrdenClientes;
}

/** Un cliente se identifica por su correo: une pedidos (incluidos invitados) y usuarios registrados */
export interface IClienteResumen {
  email: string;
  nombre: string | null;
  apellidos: string | null;
  telefono: string | null;
  tipoDocumento: string | null;
  numeroDocumento: string | null;
  registrado: boolean;
  userId: string | null;
  rol: string | null;
  cuentaActiva: boolean | null;
  fechaRegistro: Date | null;
  pedidos: number;
  pedidosPagados: number;
  totalGastado: number;
  ticketPromedio: number;
  primerPedido: Date | null;
  ultimoPedido: Date | null;
}

export interface IResumenClientes {
  total: number;
  registrados: number;
  invitados: number;
  conCompras: number;
  recurrentes: number;
  totalGastado: number;
}

export interface IRespuestaClientes extends IPaginatedResponse<IClienteResumen> {
  resumen: IResumenClientes;
}

// ─── Detalle ─────────────────────────────────────────────────────────────────

export interface IDireccionCliente {
  departamento: string;
  provincia: string;
  distrito: string;
  direccion: string;
  numero?: string;
  referencia?: string;
  usos: number;
  ultimoUso: Date;
}

export interface IProductoComprado {
  productId: string;
  nombre: string;
  variante: string | null;
  cantidad: number;
  total: number;
}

export interface ICuponUsado {
  codigo: string;
  usos: number;
  descuentoTotal: number;
}

export interface IPedidoCliente {
  _id: string;
  codigoPedido: string | null;
  orderNumber: string;
  createdAt: Date;
  status: string;
  paymentStatus: string;
  paymentProvider: string;
  deliveryMethod: string;
  items: number;
  totalPrice: number;
  cupon: string | null;
}

export interface IVentaPosCliente {
  _id: string;
  receiptNumber: string | null;
  receiptType: string;
  createdAt: Date;
  status: string;
  paymentMethod: string;
  totalPrice: number;
}

export interface IEstadisticasCliente {
  pedidos: number;
  pedidosPagados: number;
  pedidosCancelados: number;
  totalGastado: number;
  ticketPromedio: number;
  primerPedido: Date | null;
  ultimoPedido: Date | null;
  comprasPos: number;
  totalPos: number;
}

export interface IClienteDetalle {
  perfil: Omit<IClienteResumen, 'pedidos' | 'pedidosPagados' | 'totalGastado' | 'ticketPromedio' | 'primerPedido' | 'ultimoPedido'>;
  estadisticas: IEstadisticasCliente;
  direcciones: IDireccionCliente[];
  productos: IProductoComprado[];
  cupones: ICuponUsado[];
  pedidos: IPedidoCliente[];
  ventasPos: IVentaPosCliente[];
}
