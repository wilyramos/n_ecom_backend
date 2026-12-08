// File: backend/src/modules/pedidos/pedido.model.ts

import mongoose, { Schema, Document, Types } from 'mongoose';

// ─── Enums ────────────────────────────────────────────────────────────────────

export enum EstadoPedido {
  AWAITING_PAYMENT = 'awaiting_payment',
  PROCESSING = 'processing',
  SHIPPED = 'shipped',
  DELIVERED = 'delivered',
  CANCELED = 'canceled',
  PAID_BUT_OUT_OF_STOCK = 'paid_but_out_of_stock',
}

export enum EstadoPago {
  PENDING = 'pending',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  REFUNDED = 'refunded',
}

export enum TipoDocumento {
  DNI = 'DNI',
  CE = 'CE',
  RUC = 'RUC',
  PASSPORT = 'PASAPORTE',
}

export enum TipoComprobante {
  BOLETA = 'boleta',
  FACTURA = 'factura',
}

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface IDireccionEnvio {
  departamento: string;
  provincia: string;
  distrito: string;
  direccion: string;
  numero?: string;
  pisoDpto?: string;
  referencia?: string;
}

export interface IPerfilCliente {
  nombre: string;
  apellidos: string;
  email: string;
  telefono: string;
  tipoDocumento: TipoDocumento;
  numeroDocumento: string;
}

export interface IInfoReceptor {
  nombre: string;
  apellidos: string;
  telefono: string;
  tipoDocumento?: TipoDocumento;
  numeroDocumento?: string;
}

export interface IInfoFacturacion {
  type: TipoComprobante;
  documentNumber: string;
  businessName?: string;
  address?: string;
}

export interface IItemPedido {
  productId: Types.ObjectId;
  variantId?: Types.ObjectId;
  variantAttributes?: Record<string, string>;
  quantity: number;
  price: number;
  nombre: string;
  imagen?: string;
}

export interface IPaymentDetails {
  brand?: string;
  lastFour?: string;
  cardType?: string;
  issuerName?: string;
  installments?: number;
  paymentMethod?: string;
}

export interface IInfoPago {
  provider: string;
  method?: string;
  gatewayOrderId?: string;
  transactionId?: string;
  paymentCode?: string;
  status: EstadoPago;
  paidAt?: Date;
  details?: IPaymentDetails;
  gatewayData?: Record<string, any>;
}

/** Medio por el que se devolvió el dinero al cliente */
export enum MedioReembolso {
  PASARELA = 'pasarela',
  TRANSFERENCIA = 'transferencia',
  EFECTIVO = 'efectivo',
  YAPE_PLIN = 'yape_plin',
  OTRO = 'otro',
}

export interface IItemDevolucion {
  /** Posición del ítem en pedido.items */
  indice: number;
  productId: Types.ObjectId;
  variantId?: Types.ObjectId;
  nombre: string;
  quantity: number;
  /** false si el producto volvió dañado/abierto y no se puede vender */
  reponerStock: boolean;
}

export interface IReembolso {
  monto: number;
  medio: MedioReembolso;
  fecha: Date;
  /** N.° de operación, voucher, etc. */
  referencia?: string;
}

export interface IDevolucion {
  _id?: Types.ObjectId;
  items: IItemDevolucion[];
  motivo: string;
  reembolso?: IReembolso;
  registradoPor?: Types.ObjectId | any;
  createdAt: Date;
}

export interface IHistorialEstado {
  status: EstadoPedido;
  changedAt: Date;
  changedBy?: Types.ObjectId | any; // <-- AUDITORÍA: Guarda el usuario que hizo el cambio
}

export interface IPedido extends Document {
  codigoPedido: string;
  orderNumber: string;
  user?: Types.ObjectId;
  customerProfile: IPerfilCliente;
  receiverInfo?: IInfoReceptor;
  deliveryMethod: 'shipping' | 'pickup';
  deliveryNotes?: string;
  invoiceInfo?: IInfoFacturacion;
  items: IItemPedido[];

  subtotal: number;
  igv: number;
  shippingCost: number;
  recargoFinanciero: number;
  descuentoEfectivo: number;
  descuentoCupon: number;
  /** Snapshot del cupón aplicado (el código puede cambiar o eliminarse después) */
  cupon?: { codigo: string; tipo: string; valor: number; descuento: number };
  totalPrice: number;
  currency: string;

  status: EstadoPedido;
  statusHistory: IHistorialEstado[];
  /** Devoluciones registradas desde el panel (parciales o totales) */
  devoluciones: IDevolucion[];
  shippingAddress: IDireccionEnvio;
  payment: IInfoPago;
  createdAt: Date;
  updatedAt: Date;
}

// ─── Sub-schemas ──────────────────────────────────────────────────────────────

const direccionEnvioSchema = new Schema<IDireccionEnvio>(
  {
    departamento: { type: String, required: true },
    provincia: { type: String, required: true },
    distrito: { type: String, required: true },
    direccion: { type: String, required: true },
    numero: { type: String },
    pisoDpto: { type: String },
    referencia: { type: String },
  },
  { _id: false }
);

const perfilClienteSchema = new Schema<IPerfilCliente>(
  {
    nombre: { type: String, required: true },
    apellidos: { type: String, required: true },
    email: { type: String, required: true },
    telefono: { type: String, required: true },
    tipoDocumento: { type: String, enum: Object.values(TipoDocumento), required: true },
    numeroDocumento: { type: String, required: true },
  },
  { _id: false }
);

const infoReceptorSchema = new Schema<IInfoReceptor>(
  {
    nombre: { type: String, required: true },
    apellidos: { type: String, required: true },
    telefono: { type: String, required: true },
    tipoDocumento: { type: String, enum: Object.values(TipoDocumento) },
    numeroDocumento: { type: String },
  },
  { _id: false }
);

const infoFacturacionSchema = new Schema<IInfoFacturacion>(
  {
    type: { type: String, enum: Object.values(TipoComprobante), required: true },
    documentNumber: { type: String, required: true },
    businessName: { type: String },
    address: { type: String },
  },
  { _id: false }
);

const itemPedidoSchema = new Schema<IItemPedido>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId },
    variantAttributes: { type: Map, of: String },
    quantity: { type: Number, required: true },
    price: { type: Number, required: true },
    nombre: { type: String, required: true },
    imagen: { type: String },
  },
  { _id: false }
);

const paymentDetailsSchema = new Schema<IPaymentDetails>(
  {
    brand: { type: String },
    lastFour: { type: String },
    cardType: { type: String },
    issuerName: { type: String },
    installments: { type: Number },
    paymentMethod: { type: String },
  },
  { _id: false }
);

const infoPagoSchema = new Schema<IInfoPago>(
  {
    provider: { type: String, required: true },
    method: { type: String },
    gatewayOrderId: { type: String },
    transactionId: { type: String },
    paymentCode: { type: String },
    status: { type: String, enum: Object.values(EstadoPago), default: EstadoPago.PENDING },
    paidAt: { type: Date },
    details: { type: paymentDetailsSchema },
    gatewayData: { type: Schema.Types.Mixed },
  },
  { _id: false }
);

const historialEstadoSchema = new Schema<IHistorialEstado>(
  {
    status: { type: String, enum: Object.values(EstadoPedido), required: true },
    changedAt: { type: Date, default: Date.now },
    changedBy: { type: Schema.Types.ObjectId, ref: 'User' }, // <-- AUDITORÍA
  },
  { _id: false }
);

const itemDevolucionSchema = new Schema<IItemDevolucion>(
  {
    indice: { type: Number, required: true, min: 0 },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId },
    nombre: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    reponerStock: { type: Boolean, required: true },
  },
  { _id: false }
);

const reembolsoSchema = new Schema<IReembolso>(
  {
    monto: { type: Number, required: true, min: 0 },
    medio: { type: String, enum: Object.values(MedioReembolso), required: true },
    fecha: { type: Date, required: true },
    referencia: { type: String, trim: true },
  },
  { _id: false }
);

const devolucionSchema = new Schema<IDevolucion>({
  items: { type: [itemDevolucionSchema], default: [] },
  motivo: { type: String, required: true, trim: true },
  reembolso: { type: reembolsoSchema, required: false },
  registradoPor: { type: Schema.Types.ObjectId, ref: 'User' },
  createdAt: { type: Date, default: Date.now },
});

// ─── Schema principal ─────────────────────────────────────────────────────────

const pedidoSchema = new Schema<IPedido>(
  {
    codigoPedido: { type: String, unique: true, required: true },
    orderNumber: { type: String, unique: true, required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: false },
    customerProfile: { type: perfilClienteSchema, required: true },
    receiverInfo: { type: infoReceptorSchema, required: false },
    deliveryMethod: { type: String, enum: ['shipping', 'pickup'], default: 'shipping' },
    deliveryNotes: { type: String, required: false },
    invoiceInfo: { type: infoFacturacionSchema, required: false },
    items: { type: [itemPedidoSchema], required: true },

    subtotal: { type: Number, required: true },
    igv: { type: Number, required: true },
    shippingCost: { type: Number, default: 0 },
    recargoFinanciero: { type: Number, default: 0 },
    descuentoEfectivo: { type: Number, default: 0 },
    descuentoCupon: { type: Number, default: 0 },
    cupon: {
      codigo: { type: String, uppercase: true, trim: true },
      tipo: { type: String },
      valor: { type: Number },
      descuento: { type: Number },
      _id: false,
    },
    totalPrice: { type: Number, required: true },
    currency: { type: String, default: 'PEN' },

    status: { type: String, enum: Object.values(EstadoPedido), default: EstadoPedido.AWAITING_PAYMENT },
    statusHistory: { type: [historialEstadoSchema], default: [] },
    devoluciones: { type: [devolucionSchema], default: [] },
    shippingAddress: { type: direccionEnvioSchema, required: true },
    payment: { type: infoPagoSchema, required: true },
  },
  { timestamps: true }
);

// ─── Índices ──────────────────────────────────────────────────────────────────

pedidoSchema.index({ codigoPedido: 1 });
pedidoSchema.index({ orderNumber: 1 });
pedidoSchema.index({ user: 1 });
pedidoSchema.index({ status: 1 });
pedidoSchema.index({ 'payment.transactionId': 1 });
pedidoSchema.index({ 'payment.gatewayOrderId': 1 });
pedidoSchema.index({ 'payment.paymentCode': 1 });
// Conteo de usos por cupón (lo consulta el módulo cupon)
pedidoSchema.index({ 'cupon.codigo': 1, status: 1 });
pedidoSchema.index({ 'customerProfile.email': 1, user: 1 });

const Pedido = mongoose.model<IPedido>('Pedido', pedidoSchema);

export default Pedido;