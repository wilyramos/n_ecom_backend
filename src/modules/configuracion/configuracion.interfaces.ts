// File: backend/src/modules/configuracion/configuracion.interfaces.ts

import { ClaveMetodoPago } from './configuracion.model';

/** Método de pago tal como lo ven el admin y el checkout */
export interface IMetodoPagoDTO {
  clave: ClaveMetodoPago;
  nombre: string;
  descripcion: string;
  orden: number;
  /** Interruptor del admin */
  habilitado: boolean;
  /** Credenciales de la pasarela cargadas en el servidor (efectivo no las necesita). Nunca se expone el valor. */
  credenciales: boolean;
  /** Se ofrece en el checkout: habilitado y con credenciales */
  disponible: boolean;
}

export interface ConfiguracionPagosDTO {
  mpRecargoPorcentaje: number;
  /** Interruptor del admin (se mantiene por compatibilidad: es el mismo de metodos.mercadopago) */
  mercadopagoHabilitado: boolean;
  /** Credenciales cargadas en el servidor (MP_ACCESS_TOKEN). Nunca se expone el valor. */
  mercadopagoCredenciales: boolean;
  /** Mercado Pago se ofrece en el checkout solo si está habilitado y con credenciales */
  mercadopagoDisponible: boolean;
  /** Todos los métodos ordenados */
  metodos: IMetodoPagoDTO[];
}

export interface ICambioMetodoPago {
  clave: ClaveMetodoPago;
  habilitado?: boolean;
  nombre?: string;
  descripcion?: string;
  orden?: number;
}

export interface ICambiosConfiguracionPagos {
  mpRecargoPorcentaje?: number;
  mercadopagoHabilitado?: boolean;
  metodos?: ICambioMetodoPago[];
}
