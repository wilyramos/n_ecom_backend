// File: backend/src/modules/inventory/inventory.interfaces.ts

import { Types } from 'mongoose';
import { IReferenciaMovimiento, TipoMovimiento } from './inventory.model';
import { IPaginatedResponse } from '../../utils/pagination';

// ─── Registro de movimientos ─────────────────────────────────────────────────

export interface IMovimientoInput {
  tipo: TipoMovimiento;
  productoId: string | Types.ObjectId;
  varianteId?: string | Types.ObjectId | null;
  /** Variación de unidades: positiva = entrada, negativa = salida */
  cantidad: number;
  referencia?: IReferenciaMovimiento;
  motivo?: string;
  usuarioId?: string | Types.ObjectId;
}

/** Contexto opcional que acompaña a una operación de stock (para el kardex) */
export interface IContextoMovimiento {
  referencia?: IReferenciaMovimiento;
  motivo?: string;
  usuarioId?: string | Types.ObjectId;
}

/** Ítem mínimo para descontar/reponer (pedidos online y POS usan nombres distintos) */
export interface IItemStock {
  productId: string | Types.ObjectId;
  variantId?: string | Types.ObjectId | null;
  quantity: number;
}

// ─── Ajustes manuales ────────────────────────────────────────────────────────

export type TipoAjuste = 'entrada' | 'salida' | 'conteo';

export interface IAjusteStockInput {
  productoId: string;
  varianteId?: string;
  tipo: TipoAjuste;
  /** entrada/salida: unidades a sumar/restar. conteo: stock real contado */
  cantidad: number;
  motivo: string;
  usuarioId?: string | Types.ObjectId;
}

export interface IResultadoAjuste {
  productoId: string;
  varianteId?: string;
  stockAnterior: number;
  stockActual: number;
  cantidad: number;
}

// ─── Listado de stock ────────────────────────────────────────────────────────

export type EstadoStock = 'agotado' | 'bajo' | 'disponible';
export type OrdenStock = 'stock_asc' | 'stock_desc' | 'nombre' | 'valor_desc';

export interface IFiltrosStock {
  page: number;
  limit: number;
  search?: string;
  categoria?: string;
  estado?: EstadoStock;
  /** Unidades a partir de las cuales el stock se considera bajo (incluido) */
  umbral: number;
  orden: OrdenStock;
  incluirInactivos: boolean;
}

/** Una fila por variante, o por producto si no tiene variantes */
export interface IFilaStock {
  productoId: string;
  varianteId: string | null;
  nombre: string;
  varianteNombre: string | null;
  sku: string | null;
  imagen: string | null;
  categoria: string | null;
  isActive: boolean;
  stock: number;
  precio: number;
  costo: number;
  estado: EstadoStock;
}

export interface IResumenStock {
  totalSkus: number;
  agotados: number;
  bajos: number;
  unidades: number;
  valorCosto: number;
  valorVenta: number;
}

export interface IRespuestaStock extends IPaginatedResponse<IFilaStock> {
  resumen: IResumenStock;
  umbral: number;
}

// ─── Kardex ──────────────────────────────────────────────────────────────────

export interface IFiltrosMovimientos {
  page: number;
  limit: number;
  productoId?: string;
  varianteId?: string;
  tipo?: TipoMovimiento;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
}
