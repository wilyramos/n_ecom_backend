// File: backend/src/modules/pedidos/pedido.service.ts

import Pedido, { IPedido, EstadoPedido, EstadoPago, IDevolucion, IItemDevolucion, MedioReembolso } from './pedido.model';
import { UsersService } from '../users/users.service';
import { CrearPedidoInput, RegistrarDevolucionInput } from './pedido.schema';
import { Counter } from '../../models/Counter';
import {
  IPedidoQueryParams,
  IRespuestaPedidosPaginados,
  IEstadisticasPedidos,
  IRespuestaCrearPedido,
} from './pedido.interfaces';
import { Types, FilterQuery } from 'mongoose';
import crypto from 'crypto';
import { PaymentGatewayFactory } from './gateways/payment-gateway.factory';
import { OrderEmail } from '../../emails/OrderEmailResend';
import { InventoryService } from '../inventory/inventory.service';
import { IContextoMovimiento } from '../inventory/inventory.interfaces';
import { TipoMovimiento } from '../inventory/inventory.model';
import { AppError } from '../../utils/AppError';
import { textoARegex } from '../../utils/query';
import Product from '../../models/Product';
import { cuponService } from '../cupon/cupon.service';
import { verificarPreciosContraBD } from './pedido-precios';
import { configuracionService } from '../configuracion/configuracion.service';

/**
 * Costo de envío que se cobra en cada pedido. Hoy el envío es gratis a todo el Perú.
 * Lo fija el servidor: el "shippingCost" que manda el cliente se ignora.
 */
const COSTO_ENVIO = 0;

// Descuento fijo por unidad de iPhone al pagar en efectivo/transferencia
const CASH_DISCOUNT_IPHONE = 100;
const CASH_PROVIDER = 'efectivo';
const MANUAL_PAYMENT_PROVIDERS = [CASH_PROVIDER, 'transferencia'];

interface StatsAggregationResult {
  ventasAprobadas: Array<{ montoTotal: number; conteoAprobados: number }>;
  estadosOperativos: Array<{ _id: string; count: number }>;
}

const TRANSICIONES_VALIDAS: Record<EstadoPedido, EstadoPedido[]> = {
  [EstadoPedido.AWAITING_PAYMENT]: [EstadoPedido.PROCESSING, EstadoPedido.CANCELED],
  [EstadoPedido.PROCESSING]: [
    EstadoPedido.SHIPPED,
    EstadoPedido.DELIVERED,
    EstadoPedido.PAID_BUT_OUT_OF_STOCK,
    EstadoPedido.CANCELED,
  ],
  [EstadoPedido.PAID_BUT_OUT_OF_STOCK]: [EstadoPedido.PROCESSING, EstadoPedido.CANCELED],
  [EstadoPedido.SHIPPED]: [EstadoPedido.DELIVERED, EstadoPedido.CANCELED],
  [EstadoPedido.DELIVERED]: [],
  [EstadoPedido.CANCELED]: [],
};

export class PedidoService {
  /**
   * Genera el identificador alfanumérico complejo para pasarelas (ej: 2609240004B705)
   */
  /** Referencia del pedido para el kardex de inventario */
  private contextoInventario(pedido: IPedido): IContextoMovimiento {
    return {
      referencia: {
        modelo: 'Pedido',
        id: pedido._id as Types.ObjectId,
        codigo: pedido.codigoPedido || pedido.orderNumber,
      },
    };
  }

  /** Unidades de cada ítem que ya volvieron al stock por devoluciones (clave: índice en pedido.items) */
  private unidadesRepuestasPorDevolucion(pedido: IPedido): Map<number, number> {
    const mapa = new Map<number, number>();
    for (const dev of pedido.devoluciones ?? []) {
      for (const it of dev.items) {
        if (it.reponerStock) mapa.set(it.indice, (mapa.get(it.indice) ?? 0) + it.quantity);
      }
    }
    return mapa;
  }

  /** Unidades devueltas de cada ítem (vuelvan o no al stock) */
  private unidadesDevueltas(pedido: IPedido): Map<number, number> {
    const mapa = new Map<number, number>();
    for (const dev of pedido.devoluciones ?? []) {
      for (const it of dev.items) mapa.set(it.indice, (mapa.get(it.indice) ?? 0) + it.quantity);
    }
    return mapa;
  }

  /**
   * Ítems a reponer al cancelar: lo comprado menos lo que ya se repuso por devoluciones
   * (evita sumar dos veces el mismo stock).
   */
  private itemsPorReponerAlCancelar(pedido: IPedido) {
    const repuestas = this.unidadesRepuestasPorDevolucion(pedido);
    return pedido.items
      .map((item, indice) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity - (repuestas.get(indice) ?? 0),
      }))
      .filter((item) => item.quantity > 0);
  }

  private async generarNumeroPedido(): Promise<string> {
    const hoy = new Date();
    const year = hoy.getFullYear().toString().slice(-2);
    const month = String(hoy.getMonth() + 1).padStart(2, '0');
    const day = String(hoy.getDate()).padStart(2, '0');
    const fechaStr = `${year}${month}${day}`;

    const inicioDia = new Date(hoy);
    inicioDia.setHours(0, 0, 0, 0);

    const finDia = new Date(hoy);
    finDia.setHours(23, 59, 59, 999);

    const conteo = await Pedido.countDocuments({
      createdAt: { $gte: inicioDia, $lt: finDia },
    });

    const secuencia = String(conteo + 1).padStart(4, '0');
    const randomSalt = crypto.randomBytes(2).toString('hex').toUpperCase();

    return `${fechaStr}${secuencia}${randomSalt}`;
  }

  /**
   * Genera un código de pedido secuencial, corto y amigable para el cliente (ej: 10015)
   */
  private async generarCodigoPedidoLegible(): Promise<string> {
    const counter = await Counter.findOneAndUpdate(
      { name: 'PEDIDOS' },
      { $inc: { seq: 1 } },
      { new: true, upsert: true }
    );
    const baseNumber = 10000;
    return String(baseNumber + counter.seq);
  }

  /**
   * Calcula el descuento de pago en efectivo: S/ 100 por unidad de productos
   * de la categoría iPhone. Se recalcula en servidor con la categoría real
   * de la base de datos; nunca se confía en lo que envía el cliente.
   */
  private async calcularDescuentoEfectivo(items: CrearPedidoInput['items']): Promise<number> {
    const ids = [...new Set(items.map((item) => item.productId))].map((id) => new Types.ObjectId(id));
    const productos = await Product.find({ _id: { $in: ids } })
      .select('_id categoria')
      .populate('categoria', 'nombre slug')
      .lean();

    const esIphone = (categoria: any) => {
      const nombre = String(categoria?.nombre ?? '').toLowerCase().replace(/[\s\-_]+/g, '');
      const slug = String(categoria?.slug ?? '').toLowerCase().replace(/[\s\-_]+/g, '');
      return nombre.includes('iphone') || slug.includes('iphone');
    };

    const iphoneIds = new Set(
      productos.filter((p: any) => esIphone(p.categoria)).map((p: any) => String(p._id))
    );

    const unidadesIphone = items
      .filter((item) => iphoneIds.has(item.productId))
      .reduce((acc, item) => acc + item.quantity, 0);

    return unidadesIphone * CASH_DISCOUNT_IPHONE;
  }

  private calcularTotales(
    items: CrearPedidoInput['items'],
    shippingCost: number,
    provider: string,
    descuentoEfectivo = 0,
    descuentoCupon = 0,
    mpRecargoPorcentaje = 0
  ) {
    const montoTotalItems = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
    // El recargo de la pasarela se calcula sobre lo que realmente se cobra por productos (con cupón)
    const baseProductos = montoTotalItems - descuentoCupon;
    const recargoFinanciero =
      provider === 'mercadopago'
        ? Number((baseProductos * (mpRecargoPorcentaje / 100)).toFixed(2))
        : 0;

    const totalPrice =
      baseProductos - descuentoEfectivo + shippingCost + recargoFinanciero;
    const subtotal = Number((totalPrice / 1.18).toFixed(2));
    const igv = Number((totalPrice - subtotal).toFixed(2));

    return {
      subtotal,
      igv,
      shippingCost,
      recargoFinanciero,
      descuentoEfectivo,
      descuentoCupon,
      totalPrice: Number(totalPrice.toFixed(2)),
    };
  }

  async dispararCorreosConfirmacion(
    pedido: IPedido,
    opciones: { notificarAdmins?: boolean } = {}
  ): Promise<void> {
    const { notificarAdmins = true } = opciones;
    try {
      const fullAddress =
        pedido.deliveryMethod === 'pickup'
          ? 'Recojo en Tienda Oficial'
          : `${pedido.shippingAddress.direccion} (${pedido.shippingAddress.distrito}, ${pedido.shippingAddress.provincia} - ${pedido.shippingAddress.departamento})`;

      const customerName = `${pedido.customerProfile.nombre} ${pedido.customerProfile.apellidos || ''}`.trim();

      const itemsPayload = (pedido.items || []).map((it) => ({
        nombre: it.nombre,
        quantity: it.quantity,
        price: it.price,
        imagen: it.imagen,
      }));

      const orderCodeToShow = pedido.codigoPedido || pedido.orderNumber;

      await Promise.allSettled([
        OrderEmail.sendOrderConfirmationEmail({
          email: pedido.customerProfile.email,
          name: customerName,
          orderId: orderCodeToShow,
          totalPrice: pedido.totalPrice,
          shippingMethod: fullAddress,
          items: itemsPayload,
        }),
        ...(notificarAdmins ? [OrderEmail.notifyAdminsOnNewOrder(pedido)] : []),
      ]);
    } catch (error) {
      console.error(`⚠️ [PedidoService] Fallo enviando correos de orden #${pedido.codigoPedido || pedido.orderNumber}:`, error);
    }
  }

  async confirmarPagoAprobado(pedido: IPedido, transactionId: string, gatewayData?: any): Promise<void> {
    if (pedido.payment.status === EstadoPago.APPROVED) return;

    pedido.payment.status = EstadoPago.APPROVED;
    pedido.payment.transactionId = transactionId;
    pedido.payment.paidAt = new Date();

    if (gatewayData) {
      pedido.payment.gatewayData = gatewayData;

      if (pedido.payment.provider === 'culqi') {
        const source = gatewayData.source || gatewayData.charges?.[0]?.source;

        pedido.payment.details = {
          installments: gatewayData.installments || gatewayData.metadata?.installments || 1,
        };

        if (source) {
          if (source.iin) {
            pedido.payment.details.brand = source.iin.card_brand || source.iin.card_type;
            pedido.payment.details.issuerName = source.iin.issuer?.name;
            pedido.payment.details.cardType = source.iin.card_category;
          }

          if (source.last_four) {
            pedido.payment.details.lastFour = source.last_four;
            pedido.payment.details.paymentMethod = 'tarjeta';
          } else if (source.type === 'yape') {
            pedido.payment.details.paymentMethod = 'yape';
            pedido.payment.details.brand = 'Yape';
          }
        } else if (gatewayData.payment_code) {
          pedido.payment.details.paymentMethod = 'pagoefectivo';
        }
      }
    }

    pedido.status = EstadoPedido.PROCESSING;
    pedido.statusHistory.push({ status: EstadoPedido.PROCESSING, changedAt: new Date() });

    await pedido.save();
    await InventoryService.descontarStockItems(pedido.items, this.contextoInventario(pedido));

    // En efectivo los admins ya fueron avisados al crear el pedido: no duplicar el aviso
    const esEfectivoPago = pedido.payment.provider.toLowerCase() === CASH_PROVIDER;
    this.dispararCorreosConfirmacion(pedido, { notificarAdmins: !esEfectivoPago }).catch((err) =>
      console.error('Error background correo confirmación:', err)
    );
  }

  async crearPedido(data: CrearPedidoInput, userId?: string): Promise<IRespuestaCrearPedido<IPedido>> {
    // Precios: el servidor verifica contra la BD antes de calcular cualquier total o cobro
    await verificarPreciosContraBD(data.items);

    const orderNumber = await this.generarNumeroPedido();
    const codigoPedido = await this.generarCodigoPedidoLegible();

    // El método debe estar habilitado en el admin (no se confía en lo que muestre el navegador)
    await configuracionService.asegurarMetodoDisponible(data.payment.provider);

    const esEfectivo = data.payment.provider.toLowerCase() === CASH_PROVIDER;
    const descuentoEfectivo = esEfectivo ? await this.calcularDescuentoEfectivo(data.items) : 0;

    // Cupón: se valida y recalcula en servidor. Si no es válido, el pedido no se crea.
    const cupon = data.cuponCodigo
      ? await cuponService.calcularDescuento({
          codigo: data.cuponCodigo,
          items: data.items,
          email: data.customerProfile.email,
        })
      : null;
    const descuentoCupon = cupon?.descuento ?? 0;

    // Recargo de Mercado Pago configurable desde el panel admin (solo se usa si el pago es con MP)
    let mpRecargoPorcentaje = 0;
    if (data.payment.provider.toLowerCase() === 'mercadopago') {
      // Mercado Pago debe estar habilitado en el admin y con credenciales; no se confía solo en el cliente
      await configuracionService.asegurarMercadoPagoDisponible();
      mpRecargoPorcentaje = await configuracionService.obtenerRecargoMP();
    }

    const { subtotal, igv, shippingCost, recargoFinanciero, totalPrice } = this.calcularTotales(
      data.items,
      COSTO_ENVIO,
      data.payment.provider,
      descuentoEfectivo,
      descuentoCupon,
      mpRecargoPorcentaje
    );

    // Cupón + descuento de efectivo no pueden dejar el pedido en S/ 0 o negativo
    if (totalPrice <= 0) {
      throw new AppError(
        'El total a pagar debe ser mayor a S/ 0.00. Revisa el cupón o el descuento aplicado.',
        400
      );
    }

    // Monto mínimo de cobro con tarjeta (Culqi). Configurable con CULQI_MIN_AMOUNT
    const minimoCulqi = Number(process.env.CULQI_MIN_AMOUNT || 3);
    if (data.payment.provider.toLowerCase() === 'culqi' && totalPrice < minimoCulqi) {
      throw new AppError(
        `El monto mínimo para pagar con tarjeta es S/ ${minimoCulqi.toFixed(2)}.`,
        400
      );
    }

    const nuevoPedido = new Pedido({
      codigoPedido,
      orderNumber,
      user: userId ? new Types.ObjectId(userId) : undefined,
      customerProfile: {
        ...data.customerProfile,
        email: data.customerProfile.email.trim().toLowerCase(),
      },
      receiverInfo: data.receiverInfo,
      deliveryNotes: data.deliveryNotes,
      deliveryMethod: data.deliveryMethod,
      invoiceInfo: data.invoiceInfo,
      items: data.items.map((item) => ({
        ...item,
        productId: new Types.ObjectId(item.productId),
        variantId: item.variantId ? new Types.ObjectId(item.variantId) : undefined,
      })),
      subtotal,
      igv,
      shippingCost,
      recargoFinanciero,
      descuentoEfectivo,
      descuentoCupon,
      cupon: cupon ?? undefined,
      totalPrice,
      currency: data.currency || 'PEN',
      status: EstadoPedido.AWAITING_PAYMENT,
      statusHistory: [{ status: EstadoPedido.AWAITING_PAYMENT, changedAt: new Date() }],
      shippingAddress: data.shippingAddress,
      payment: {
        provider: data.payment.provider,
        method: data.payment.method,
        paymentCode: data.payment.paymentCode,
        status: EstadoPago.PENDING,
      },
    });

    let initPoint: string | null = null;
    let culqiOrderId: string | null = null;

    const gatewayService = PaymentGatewayFactory.get(data.payment.provider);

    if (gatewayService) {
      const gatewayResult = await gatewayService.crearPreferencia(nuevoPedido, data, userId);
      initPoint = gatewayResult.initPoint || null;
      culqiOrderId = data.payment.provider === 'culqi' ? gatewayResult.gatewayOrderId || null : null;

      if (gatewayResult.gatewayOrderId) {
        nuevoPedido.payment.gatewayOrderId = gatewayResult.gatewayOrderId;
      }
      if (gatewayResult.gatewayData) {
        nuevoPedido.payment.gatewayData = gatewayResult.gatewayData;
      }
    }

    await nuevoPedido.save();

    // Límites del cupón, verificados después de guardar para cubrir pedidos simultáneos
    if (cupon) {
      try {
        await cuponService.confirmarUsoTrasGuardar(cupon.codigo, data.customerProfile.email);
      } catch (error) {
        await Pedido.deleteOne({ _id: nuevoPedido._id });
        throw error;
      }
    }

    // Pago en efectivo: avisar a los administradores de inmediato para coordinar el cobro
    if (esEfectivo) {
      OrderEmail.notifyAdminsOnNewOrder(nuevoPedido, { pagoPendiente: true }).catch((err) =>
        console.error('⚠️ [PedidoService] Error notificando admins por pedido en efectivo:', err)
      );
    }

    if (userId) {
      UsersService.syncCheckoutProfile(userId, {
        nombre: data.customerProfile.nombre,
        apellidos: data.customerProfile.apellidos,
        telefono: data.customerProfile.telefono,
        tipoDocumento: data.customerProfile.tipoDocumento,
        numeroDocumento: data.customerProfile.numeroDocumento,
      }).catch((err) =>
        console.error('⚠️ [PedidoService] Error sincronizando datos al perfil de usuario:', err)
      );
    }

    return { pedido: nuevoPedido, initPoint, culqiOrderId };
  }

  async cancelarPedidoAbordado(identificador: string): Promise<void> {
    const cleanSearch = identificador.trim();
    const pedido = await Pedido.findOne({
      $or: [
        { codigoPedido: cleanSearch },
        { orderNumber: cleanSearch }
      ]
    });

    if (!pedido || pedido.status === EstadoPedido.CANCELED) return;

    const pagoPreviamenteAprobado = pedido.payment.status === EstadoPago.APPROVED;

    pedido.status = EstadoPedido.CANCELED;
    pedido.payment.status = EstadoPago.REJECTED;
    pedido.statusHistory.push({ status: EstadoPedido.CANCELED, changedAt: new Date() });

    await pedido.save();

    if (pagoPreviamenteAprobado) {
      await InventoryService.reponerStockItems(this.itemsPorReponerAlCancelar(pedido), this.contextoInventario(pedido));
      console.log(`📦 [Inventario] Stock repuesto para pedido cancelado #${pedido.codigoPedido || pedido.orderNumber}`);
    }
  }

  async procesarCargoCulqi(
    orderNumber: string,
    culqiTokenOrOrder: string,
    parameters3DS?: Record<string, unknown>,
    deviceFingerPrintId?: string,
    installments: number = 1
  ) {
    const pedido = await Pedido.findOne({ orderNumber: orderNumber.trim() });

    if (!pedido) throw Object.assign(new Error('No se encontró el pedido a procesar.'), { statusCode: 404 });
    if (pedido.payment.status === EstadoPago.APPROVED) return { pedido, status: 'approved' };
    if (!process.env.CULQI_API_KEY) throw Object.assign(new Error('Configuración incompleta: CULQI_API_KEY ausente.'), { statusCode: 500 });

    if (culqiTokenOrOrder.startsWith('chr_')) {
      const fetchChargeRes = await fetch(`https://api.culqi.com/v2/charges/${culqiTokenOrOrder}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.CULQI_API_KEY}`,
        },
      });

      const chargeData = (await fetchChargeRes.json()) as Record<string, any>;

      if (
        !fetchChargeRes.ok ||
        chargeData.outcome?.type !== 'venta_exitosa' ||
        (chargeData.action_code && chargeData.action_code !== '000')
      ) {
        pedido.status = EstadoPedido.CANCELED;
        pedido.payment.status = EstadoPago.REJECTED;
        pedido.payment.gatewayData = { ...(pedido.payment.gatewayData || {}), lastError: chargeData };
        await pedido.save();

        throw Object.assign(new Error(chargeData.user_message || 'Transacción denegada por el banco emisor.'), { statusCode: 400 });
      }

      await this.confirmarPagoAprobado(pedido, chargeData.id, chargeData);
      return { pedido, status: 'approved' };
    }

    if (culqiTokenOrOrder.startsWith('ord_')) {
      const fetchOrderRes = await fetch(`https://api.culqi.com/v2/orders/${culqiTokenOrOrder}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.CULQI_API_KEY}`,
        },
      });

      const orderData = (await fetchOrderRes.json()) as Record<string, any>;
      pedido.payment.gatewayData = orderData;

      if (!fetchOrderRes.ok) {
        pedido.status = EstadoPedido.CANCELED;
        pedido.payment.status = EstadoPago.REJECTED;
        pedido.payment.gatewayData = { ...(pedido.payment.gatewayData || {}), lastError: orderData };
        await pedido.save();

        throw Object.assign(new Error(orderData.user_message || 'El proceso de validación fue cancelado.'), { statusCode: 400 });
      }

      if (orderData.state === 'paid') {
        const chargeId = orderData.charges && orderData.charges.length > 0 ? orderData.charges[0].id : orderData.id;
        await this.confirmarPagoAprobado(pedido, chargeId, orderData);
        return { pedido, status: 'approved' };
      }

      if (orderData.state === 'pending' && orderData.payment_code) {
        pedido.payment.status = EstadoPago.PENDING;
        pedido.payment.gatewayOrderId = culqiTokenOrOrder;
        pedido.payment.paymentCode = orderData.payment_code;
        pedido.status = EstadoPedido.AWAITING_PAYMENT;
        await pedido.save();
        return { pedido, status: 'pending', paymentCode: orderData.payment_code };
      }

      pedido.status = EstadoPedido.CANCELED;
      pedido.payment.status = EstadoPago.REJECTED;

      let userMessage = 'La transacción fue rechazada por el banco emisor o cancelada.';
      if (orderData.charges && orderData.charges.length > 0) {
        userMessage = orderData.charges[0].user_message || userMessage;
      }

      await pedido.save();
      throw Object.assign(new Error(userMessage), { statusCode: 400 });
    }

    const amountInCents = Math.round(pedido.totalPrice * 100);
    const cleanPhone = (pedido.customerProfile.telefono || '').replace(/\D/g, '').substring(0, 15);

    const payload: Record<string, any> = {
      amount: amountInCents,
      currency_code: pedido.currency || 'PEN',
      email: pedido.customerProfile.email,
      source_id: culqiTokenOrOrder,
      antifraud_details: {
        first_name: pedido.customerProfile.nombre,
        last_name: pedido.customerProfile.apellidos,
        phone_number: cleanPhone.length >= 5 ? cleanPhone : '999999999',
        ...(deviceFingerPrintId && { device_finger_print_id: deviceFingerPrintId }),
      },
      metadata: { orderNumber: pedido.orderNumber },
    };

    if (installments && installments > 1) {
      payload.installments = installments;
    }

    if (parameters3DS) {
      payload.authentication_3DS = parameters3DS;
    }

    const culqiResponse = await fetch('https://api.culqi.com/v2/charges', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.CULQI_API_KEY}`,
      },
      body: JSON.stringify(payload),
    });

    const culqiData = (await culqiResponse.json()) as Record<string, any>;

    if (culqiResponse.status === 200 && culqiData.action_code === 'REVIEW') {
      pedido.payment.gatewayData = { ...(pedido.payment.gatewayData || {}), last3DSChallenge: culqiData };
      await pedido.save();
      return { pedido, status: 'requires_3ds' };
    }

    const isSuccess =
      culqiResponse.status === 201 &&
      culqiData.object === 'charge' &&
      culqiData.outcome?.type === 'venta_exitosa' &&
      (!culqiData.action_code || culqiData.action_code === '000');

    if (!isSuccess) {
      pedido.status = EstadoPedido.CANCELED;
      pedido.payment.status = EstadoPago.REJECTED;
      pedido.payment.gatewayData = { ...(pedido.payment.gatewayData || {}), lastError: culqiData };
      await pedido.save();

      const errorMessage = culqiData.user_message || culqiData.merchant_message || 'Transacción denegada por el banco emisor.';
      throw Object.assign(new Error(errorMessage), { statusCode: 400 });
    }

    await this.confirmarPagoAprobado(pedido, culqiData.id, culqiData);
    return { pedido, status: 'approved' };
  }

  async obtenerMisPedidosCliente(userId: string, email: string): Promise<IPedido[]> {
    const cleanEmail = email.trim().toLowerCase();
    return await Pedido.find({
      $or: [
        { user: new Types.ObjectId(userId) },
        { user: { $exists: false }, 'customerProfile.email': cleanEmail },
        { user: null, 'customerProfile.email': cleanEmail },
      ],
    })
      .sort({ createdAt: -1 })
      .populate('user', 'nombre apellidos email');
  }

  async obtenerPedidoPorId(pedidoId: string, userId?: string, email?: string, isAdmin: boolean = false): Promise<IPedido> {
    const cleanEmail = email ? email.trim().toLowerCase() : undefined;
    let filtro: FilterQuery<IPedido> = { _id: pedidoId };

    if (!isAdmin && (userId || cleanEmail)) {
      filtro = {
        _id: pedidoId,
        $or: [
          ...(userId ? [{ user: new Types.ObjectId(userId) }] : []),
          ...(cleanEmail ? [{ 'customerProfile.email': cleanEmail }] : []),
        ],
      };
    }

    const pedido = await Pedido.findOne(filtro)
      .populate('user', 'nombre email')
      .populate('statusHistory.changedBy', 'nombre apellidos')
      .populate('devoluciones.registradoPor', 'nombre apellidos');

    if (!pedido) {
      throw new AppError(`No se encontró el pedido: ${pedidoId}`, 404);
    }
    return pedido;
  }

  async obtenerPedidoPorNumero(identificador: string): Promise<IPedido> {
    const cleanSearch = identificador.trim();
    const alphanumericOnly = cleanSearch.replace(/[^a-zA-Z0-9]/g, '');
    const flexibleRegex = new RegExp(`^${alphanumericOnly.split('').join('-?')}$`, 'i');

    const pedido = await Pedido.findOne({
      $or: [
        { codigoPedido: cleanSearch },
        { orderNumber: cleanSearch },
        { orderNumber: flexibleRegex },
        { 'payment.gatewayOrderId': cleanSearch },
        { 'payment.transactionId': cleanSearch },
      ],
    })
      .populate('user', 'nombre email')
      .populate('statusHistory.changedBy', 'nombre apellidos');

    if (!pedido) {
      throw Object.assign(new Error(`No se encontró el pedido: ${identificador}`), { statusCode: 404 });
    }
    return pedido;
  }

  async consultarTrackingPublico(identificador: string, emailOrDoc: string): Promise<IPedido> {
    const cleanSearch = identificador.trim();
    const alphanumericOnly = cleanSearch.replace(/[^a-zA-Z0-9]/g, '');
    const flexibleRegex = new RegExp(`^${alphanumericOnly.split('').join('-?')}$`, 'i');
    const docOrEmail = emailOrDoc.trim().toLowerCase();

    const pedido = await Pedido.findOne({
      $and: [
        {
          $or: [
            { codigoPedido: cleanSearch },
            { orderNumber: cleanSearch },
            { orderNumber: flexibleRegex },
            { 'payment.gatewayOrderId': cleanSearch },
          ],
        },
        {
          $or: [
            { 'customerProfile.email': docOrEmail },
            { 'customerProfile.numeroDocumento': docOrEmail },
          ],
        },
      ],
    }).select('-payment.gatewayData');

    if (!pedido) {
      throw new AppError('No se encontró el pedido con los datos proporcionados.', 404);
    }
    return pedido;
  }

  async vincularPedidosInvitado(email: string, userId: string): Promise<number> {
    const cleanEmail = email.trim().toLowerCase();
    const result = await Pedido.updateMany(
      {
        $or: [{ user: { $exists: false } }, { user: null }],
        'customerProfile.email': cleanEmail,
      },
      { $set: { user: new Types.ObjectId(userId) } }
    );
    return result.modifiedCount;
  }

  /** Filtro del listado admin de pedidos (lo comparten el listado y la exportación CSV) */
  construirFiltroPedidos(params: IPedidoQueryParams): FilterQuery<IPedido> {
    const filtro: FilterQuery<IPedido> = {};

    if (
      params.status &&
      params.status !== 'all' &&
      Object.values(EstadoPedido).includes(params.status as EstadoPedido)
    ) {
      filtro.status = params.status as EstadoPedido;
    }

    if (params.paymentStatus && params.paymentStatus !== 'all') {
      filtro['payment.status'] = params.paymentStatus;
    }

    if (params.userId) filtro.user = new Types.ObjectId(params.userId);
    if (params.paymentProvider && params.paymentProvider !== 'all') filtro['payment.provider'] = params.paymentProvider;
    if (params.deliveryMethod && params.deliveryMethod !== 'all') filtro.deliveryMethod = params.deliveryMethod;

    if (params.cupon && params.cupon !== 'all') {
      if (params.cupon === 'con') {
        filtro['cupon.codigo'] = { $exists: true, $nin: [null, ''] };
      } else if (params.cupon === 'sin') {
        filtro['cupon.codigo'] = { $in: [null, ''] };
      } else {
        // Coincidencia exacta (sin regex) para no abrir inyección de patrones
        filtro['cupon.codigo'] = params.cupon.trim().toUpperCase().slice(0, 30);
      }
    }

    // Texto escapado: un "(" o un patrón costoso ya no rompe ni bloquea la búsqueda
    const busqueda = textoARegex(params.search);
    if (busqueda) {
      filtro.$or = [
        { codigoPedido: busqueda },
        { orderNumber: busqueda },
        { 'customerProfile.email': busqueda },
        { 'customerProfile.numeroDocumento': busqueda },
      ];
    }

    if (params.dateFrom || params.dateTo) {
      filtro.createdAt = {};
      if (params.dateFrom) filtro.createdAt.$gte = new Date(params.dateFrom);
      if (params.dateTo) {
        const endOfDay = new Date(params.dateTo);
        endOfDay.setHours(23, 59, 59, 999);
        filtro.createdAt.$lte = endOfDay;
      }
    }

    return filtro;
  }

  async obtenerPedidos(params: IPedidoQueryParams): Promise<IRespuestaPedidosPaginados<IPedido>> {
    const page = Number(params.page) || 1;
    const limit = Number(params.limit) || 10;
    const skip = (page - 1) * limit;
    const filtro = this.construirFiltroPedidos(params);

    const [data, total] = await Promise.all([
      Pedido.find(filtro).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('user', 'nombre email'),
      Pedido.countDocuments(filtro),
    ]);

    return { data, pagination: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async obtenerEstadisticasPedidos(): Promise<IEstadisticasPedidos> {
    const result = await Pedido.aggregate<StatsAggregationResult>([
      {
        $facet: {
          ventasAprobadas: [
            {
              $match: {
                'payment.status': EstadoPago.APPROVED,
                status: { $ne: EstadoPedido.CANCELED },
              },
            },
            {
              $group: {
                _id: null,
                montoTotal: { $sum: '$totalPrice' },
                conteoAprobados: { $sum: 1 },
              },
            },
          ],
          estadosOperativos: [
            {
              $group: {
                _id: '$status',
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]);

    const ventasData = result[0]?.ventasAprobadas[0] || { montoTotal: 0, conteoAprobados: 0 };
    const estados = result[0]?.estadosOperativos || [];

    const getCountByStatus = (statusEnum: EstadoPedido) => {
      const found = estados.find((e) => e._id === statusEnum);
      return found ? found.count : 0;
    };

    return {
      totalRecaudado: Number(ventasData.montoTotal.toFixed(2)),
      totalApprovedOrders: ventasData.conteoAprobados,
      pendientesCount: getCountByStatus(EstadoPedido.AWAITING_PAYMENT) + getCountByStatus(EstadoPedido.PROCESSING),
      enProcesoCount: getCountByStatus(EstadoPedido.PROCESSING),
      enviadosCount: getCountByStatus(EstadoPedido.SHIPPED),
      entregadosCount: getCountByStatus(EstadoPedido.DELIVERED),
      canceladosCount: getCountByStatus(EstadoPedido.CANCELED),
    };
  }

  /**
   * Confirma manualmente el pago de un pedido en efectivo o transferencia.
   * Reutiliza el flujo de confirmación (estado, stock, correos).
   */
  async confirmarPagoManual(pedidoId: string, adminId?: string): Promise<IPedido> {
    const pedido = await Pedido.findById(pedidoId);
    if (!pedido) throw new AppError('Pedido no encontrado', 404);

    const provider = pedido.payment.provider.toLowerCase();
    if (!MANUAL_PAYMENT_PROVIDERS.includes(provider)) {
      throw new AppError('Solo se pueden confirmar manualmente los pagos en efectivo o transferencia.', 400);
    }
    if (pedido.status !== EstadoPedido.AWAITING_PAYMENT) {
      throw new AppError('Solo se puede confirmar el pago de pedidos pendientes de pago.', 400);
    }
    if (pedido.payment.status === EstadoPago.APPROVED) {
      throw new AppError('Este pedido ya tiene el pago confirmado.', 400);
    }

    await this.confirmarPagoAprobado(pedido, `manual-${adminId ?? 'admin'}-${Date.now()}`);
    return pedido;
  }

  async actualizarEstadoPedido(pedidoId: string, nuevoEstado: EstadoPedido, adminId?: string): Promise<IPedido> {
    const pedido = await Pedido.findById(pedidoId);
    if (!pedido) throw new AppError('Pedido no encontrado', 404);

    const estadoAnterior = pedido.status;
    const pagoAprobadoPrevio = pedido.payment.status === EstadoPago.APPROVED;

    if (estadoAnterior === nuevoEstado) return pedido;

    const transicionesPermitidas = TRANSICIONES_VALIDAS[estadoAnterior] || [];
    if (!transicionesPermitidas.includes(nuevoEstado)) {
      throw new AppError(
        `Cambio de estado inválido. No es posible transicionar de '${estadoAnterior}' a '${nuevoEstado}'.`,
        400
      );
    }

    pedido.status = nuevoEstado;
    pedido.statusHistory.push({
      status: nuevoEstado,
      changedAt: new Date(),
      changedBy: adminId ? new Types.ObjectId(adminId) : undefined,
    });

    if (
      pagoAprobadoPrevio &&
      nuevoEstado === EstadoPedido.CANCELED &&
      estadoAnterior !== EstadoPedido.CANCELED
    ) {
      await InventoryService.reponerStockItems(this.itemsPorReponerAlCancelar(pedido), this.contextoInventario(pedido));
      console.log(`📦 [Inventario] Stock reabastecido para la orden cancelada #${pedido.codigoPedido || pedido.orderNumber}`);
    }

    const pedidoActualizado = await pedido.save();

    await pedidoActualizado.populate('statusHistory.changedBy', 'nombre apellidos');

    if (nuevoEstado !== EstadoPedido.AWAITING_PAYMENT) {
      const customerName = `${pedidoActualizado.customerProfile.nombre} ${pedidoActualizado.customerProfile.apellidos || ''}`.trim();
      const orderCodeToShow = pedidoActualizado.codigoPedido || pedidoActualizado.orderNumber;

      OrderEmail.sendStatusUpdateEmail({
        email: pedidoActualizado.customerProfile.email,
        name: customerName,
        orderId: orderCodeToShow,
        newStatus: nuevoEstado,
        deliveryMethod: pedidoActualizado.deliveryMethod,
      }).catch((err) =>
        console.error(`⚠️ [PedidoService] Fallo enviando correo de cambio de estado a #${orderCodeToShow}:`, err)
      );
    }

    return pedidoActualizado;
  }

  /**
   * Devolución parcial o total de un pedido pagado (también entregado).
   * Repone el stock de lo que vuelve en buen estado, registra el reembolso y,
   * si se devolvió todo lo cobrado, marca el pago como reembolsado.
   * El estado logístico del pedido no cambia.
   */
  async registrarDevolucion(
    pedidoId: string,
    input: RegistrarDevolucionInput,
    adminId?: string
  ): Promise<IPedido> {
    const pedido = await Pedido.findById(pedidoId);
    if (!pedido) throw new AppError('Pedido no encontrado', 404);

    const ESTADOS_CON_DEVOLUCION = [EstadoPedido.PROCESSING, EstadoPedido.SHIPPED, EstadoPedido.DELIVERED];
    if (!ESTADOS_CON_DEVOLUCION.includes(pedido.status)) {
      throw new AppError(
        pedido.status === EstadoPedido.CANCELED
          ? 'El pedido está cancelado: su stock ya se repuso.'
          : 'Solo se pueden registrar devoluciones de pedidos pagados (en preparación, enviados o entregados).',
        400
      );
    }
    if (pedido.payment.status !== EstadoPago.APPROVED) {
      throw new AppError('El pago de este pedido no está aprobado (o ya fue reembolsado por completo).', 400);
    }

    // ─── Ítems: no se puede devolver más de lo comprado (contando devoluciones anteriores) ───
    const devueltas = this.unidadesDevueltas(pedido);
    const pedidas = new Map<number, number>();
    for (const it of input.items) pedidas.set(it.indice, (pedidas.get(it.indice) ?? 0) + it.quantity);

    const itemsDevolucion: IItemDevolucion[] = input.items.map((it) => {
      const original = pedido.items[it.indice];
      if (!original) throw new AppError('Uno de los productos no pertenece al pedido.', 400);
      const disponible = original.quantity - (devueltas.get(it.indice) ?? 0);
      if ((pedidas.get(it.indice) ?? 0) > disponible) {
        throw new AppError(
          `"${original.nombre}": solo quedan ${disponible} unidad(es) por devolver.`,
          400
        );
      }
      return {
        indice: it.indice,
        productId: original.productId,
        variantId: original.variantId,
        nombre: original.nombre,
        quantity: it.quantity,
        reponerStock: it.reponerStock,
      };
    });

    // ─── Reembolso: no más de lo cobrado menos lo ya reembolsado ───
    const yaReembolsado = (pedido.devoluciones ?? []).reduce((acc, d) => acc + (d.reembolso?.monto ?? 0), 0);
    const maxReembolso = Number((pedido.totalPrice - yaReembolsado).toFixed(2));
    if (input.reembolso && input.reembolso.monto > maxReembolso + 0.001) {
      throw new AppError(`El reembolso no puede superar S/ ${maxReembolso.toFixed(2)} (lo cobrado menos lo ya reembolsado).`, 400);
    }

    const devolucion: IDevolucion = {
      items: itemsDevolucion,
      motivo: input.motivo,
      reembolso: input.reembolso
        ? {
            monto: Number(input.reembolso.monto.toFixed(2)),
            medio: input.reembolso.medio as MedioReembolso,
            fecha: input.reembolso.fecha ?? new Date(),
            referencia: input.reembolso.referencia || undefined,
          }
        : undefined,
      registradoPor: adminId ? new Types.ObjectId(adminId) : undefined,
      createdAt: new Date(),
    };

    pedido.devoluciones.push(devolucion);
    const totalReembolsado = yaReembolsado + (devolucion.reembolso?.monto ?? 0);
    if (totalReembolsado >= pedido.totalPrice - 0.001) {
      pedido.payment.status = EstadoPago.REFUNDED;
    }

    // Control de concurrencia: si otro usuario registró una devolución al mismo tiempo,
    // save() falla con VersionError y no se repone stock dos veces.
    pedido.increment();
    try {
      await pedido.save();
    } catch (error: any) {
      if (error?.name === 'VersionError') {
        throw new AppError('El pedido cambió mientras registrabas la devolución. Recarga e inténtalo de nuevo.', 409);
      }
      throw error;
    }

    const aReponer = itemsDevolucion
      .filter((it) => it.reponerStock)
      .map((it) => ({ productId: it.productId, variantId: it.variantId, quantity: it.quantity }));
    if (aReponer.length > 0) {
      await InventoryService.reponerStockItems(
        aReponer,
        { ...this.contextoInventario(pedido), motivo: input.motivo, usuarioId: adminId },
        TipoMovimiento.DEVOLUCION_ONLINE
      );
    }

    await pedido.populate([
      { path: 'statusHistory.changedBy', select: 'nombre apellidos' },
      { path: 'devoluciones.registradoPor', select: 'nombre apellidos' },
    ]);
    return pedido;
  }

  async expirarOrdenesPendientesPowerpay(): Promise<number> {
    const TOLERANCIA_MINUTOS = 10;
    const VIGENCIA_POWERPAY_MINUTOS = 30;
    const LIMITE_EXPIRACION_MS = (VIGENCIA_POWERPAY_MINUTOS + TOLERANCIA_MINUTOS) * 60 * 1000;
    const fechaCorte = new Date(Date.now() - LIMITE_EXPIRACION_MS);

    const pedidosAExpirar = await Pedido.find({
      'payment.provider': 'powerpay',
      status: EstadoPedido.AWAITING_PAYMENT,
      'payment.status': EstadoPago.PENDING,
      createdAt: { $lte: fechaCorte },
    });

    if (pedidosAExpirar.length === 0) return 0;

    for (const pedido of pedidosAExpirar) {
      pedido.status = EstadoPedido.CANCELED;
      pedido.payment.status = EstadoPago.REJECTED;
      pedido.statusHistory.push({ status: EstadoPedido.CANCELED, changedAt: new Date() });
      await pedido.save();
    }

    return pedidosAExpirar.length;
  }

  async expirarOrdenesPendientesGlobal(): Promise<number> {
    const LIMITE_EXPIRACION_MS = 24 * 60 * 60 * 1000;
    const fechaCorte = new Date(Date.now() - LIMITE_EXPIRACION_MS);

    const pedidosAExpirar = await Pedido.find({
      status: EstadoPedido.AWAITING_PAYMENT,
      'payment.status': EstadoPago.PENDING,
      createdAt: { $lte: fechaCorte },
    });

    if (pedidosAExpirar.length === 0) return 0;

    for (const pedido of pedidosAExpirar) {
      const pagoHabiaSidoAprobado = pedido.payment.status === EstadoPago.APPROVED;
      pedido.status = EstadoPedido.CANCELED;
      pedido.payment.status = EstadoPago.REJECTED;
      pedido.statusHistory.push({ status: EstadoPedido.CANCELED, changedAt: new Date() });
      await pedido.save();

      if (pagoHabiaSidoAprobado) {
        await InventoryService.reponerStockItems(this.itemsPorReponerAlCancelar(pedido), this.contextoInventario(pedido));
      }
    }

    return pedidosAExpirar.length;
  }

  async purgarOrdenesCanceladasAntiguas(): Promise<number> {
    const DIAS_RETENCION = 30;
    const fechaLimite = new Date(Date.now() - DIAS_RETENCION * 24 * 60 * 60 * 1000);

    const resultado = await Pedido.deleteMany({
      status: EstadoPedido.CANCELED,
      updatedAt: { $lte: fechaLimite },
    });

    return resultado.deletedCount;
  }
}