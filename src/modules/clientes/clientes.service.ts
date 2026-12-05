// File: backend/src/modules/clientes/clientes.service.ts

import { PipelineStage } from 'mongoose';
import Pedido, { EstadoPago, EstadoPedido, IPedido } from '../pedidos/pedido.model';
import User from '../../models/User';
import { Sale, SaleStatus } from '../../models/Sale';
import { AppError } from '../../utils/AppError';
import { buildPagination } from '../../utils/pagination';
import { escapeRegex, textoARegex } from '../../utils/query';
import {
  IClienteDetalle,
  IClienteResumen,
  ICuponUsado,
  IDireccionCliente,
  IFiltrosClientes,
  IPedidoCliente,
  IProductoComprado,
  IRespuestaClientes,
  IResumenClientes,
  IVentaPosCliente,
} from './clientes.interfaces';

const MAX_EXPORTACION = 5000;

/** Pedido que cuenta como compra: pago aprobado y no cancelado */
const esPagado = (p: Pick<IPedido, 'payment' | 'status'>) =>
  p.payment?.status === EstadoPago.APPROVED && p.status !== EstadoPedido.CANCELED;

const redondear = (n: number) => Math.round(n * 100) / 100;

export class ClientesService {
  /**
   * Pipeline base: un documento por correo, uniendo pedidos (incluye invitados)
   * y usuarios con rol cliente que aún no compran.
   */
  private pipelineBase(): PipelineStage[] {
    return [
      {
        $project: {
          _id: 0,
          email: { $toLower: { $trim: { input: '$customerProfile.email' } } },
          perfil: '$customerProfile',
          createdAt: 1,
          totalPrice: 1,
          pagado: {
            $and: [{ $eq: ['$payment.status', EstadoPago.APPROVED] }, { $ne: ['$status', EstadoPedido.CANCELED] }],
          },
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$email',
          perfilPedido: { $first: '$perfil' },
          pedidos: { $sum: 1 },
          pedidosPagados: { $sum: { $cond: ['$pagado', 1, 0] } },
          totalGastado: { $sum: { $cond: ['$pagado', '$totalPrice', 0] } },
          ultimoPedido: { $max: '$createdAt' },
          primerPedido: { $min: '$createdAt' },
        },
      },
      {
        $unionWith: {
          coll: 'users',
          pipeline: [
            { $match: { rol: 'cliente', deletedAt: null } },
            {
              $project: {
                _id: { $toLower: '$email' },
                perfilPedido: null,
                pedidos: { $literal: 0 },
                pedidosPagados: { $literal: 0 },
                totalGastado: { $literal: 0 },
                ultimoPedido: null,
                primerPedido: null,
              },
            },
          ],
        },
      },
      {
        $group: {
          _id: '$_id',
          perfilPedido: { $max: '$perfilPedido' },
          pedidos: { $sum: '$pedidos' },
          pedidosPagados: { $sum: '$pedidosPagados' },
          totalGastado: { $sum: '$totalGastado' },
          ultimoPedido: { $max: '$ultimoPedido' },
          primerPedido: { $min: '$primerPedido' },
        },
      },
      { $match: { _id: { $nin: [null, ''] } } },
      { $lookup: { from: 'users', localField: '_id', foreignField: 'email', as: 'usuario' } },
      { $addFields: { usuario: { $arrayElemAt: ['$usuario', 0] } } },
      {
        $project: {
          _id: 0,
          email: '$_id',
          nombre: { $ifNull: ['$usuario.nombre', '$perfilPedido.nombre', null] },
          apellidos: { $ifNull: ['$usuario.apellidos', '$perfilPedido.apellidos', null] },
          telefono: { $ifNull: ['$usuario.telefono', '$perfilPedido.telefono', null] },
          tipoDocumento: { $ifNull: ['$usuario.tipoDocumento', '$perfilPedido.tipoDocumento', null] },
          numeroDocumento: { $ifNull: ['$usuario.numeroDocumento', '$perfilPedido.numeroDocumento', null] },
          registrado: { $cond: [{ $ifNull: ['$usuario._id', false] }, true, false] },
          userId: { $ifNull: ['$usuario._id', null] },
          rol: { $ifNull: ['$usuario.rol', null] },
          cuentaActiva: {
            $cond: [
              { $ifNull: ['$usuario._id', false] },
              { $and: [{ $ne: ['$usuario.isActive', false] }, { $not: [{ $ifNull: ['$usuario.deletedAt', false] }] }] },
              null,
            ],
          },
          fechaRegistro: { $ifNull: ['$usuario.createdAt', null] },
          pedidos: 1,
          pedidosPagados: 1,
          totalGastado: { $round: ['$totalGastado', 2] },
          ticketPromedio: {
            $cond: [
              { $gt: ['$pedidosPagados', 0] },
              { $round: [{ $divide: ['$totalGastado', '$pedidosPagados'] }, 2] },
              0,
            ],
          },
          primerPedido: 1,
          ultimoPedido: 1,
        },
      },
    ];
  }

  private filtros(f: Omit<IFiltrosClientes, 'page' | 'limit' | 'orden'>): PipelineStage.FacetPipelineStage[] {
    const match: Record<string, unknown> = {};
    const regex = textoARegex(f.search);
    if (regex) {
      match.$or = [
        { nombre: regex },
        { apellidos: regex },
        { email: regex },
        { numeroDocumento: regex },
        { telefono: regex },
      ];
    }
    if (f.tipo) match.registrado = f.tipo === 'registrado';
    if (f.segmento === 'con_compras') match.pedidosPagados = { $gt: 0 };
    if (f.segmento === 'sin_compras') match.pedidosPagados = 0;
    if (f.segmento === 'recurrentes') match.pedidosPagados = { $gte: 2 };
    return Object.keys(match).length ? [{ $match: match }] : [];
  }

  private orden(orden: IFiltrosClientes['orden']): Record<string, 1 | -1> {
    switch (orden) {
      case 'gasto_desc':
        return { totalGastado: -1, email: 1 };
      case 'pedidos_desc':
        return { pedidosPagados: -1, pedidos: -1, email: 1 };
      case 'nombre':
        return { nombre: 1, apellidos: 1, email: 1 };
      default:
        // Último pedido primero; los que nunca compraron, por fecha de registro
        return { ultimoPedido: -1, fechaRegistro: -1, email: 1 };
    }
  }

  private normalizar(c: Record<string, unknown>): IClienteResumen {
    return {
      ...(c as unknown as IClienteResumen),
      userId: c.userId ? String(c.userId) : null,
    };
  }

  async listar(f: IFiltrosClientes): Promise<IRespuestaClientes> {
    const filtros = this.filtros(f);
    const pipeline: PipelineStage[] = [
      ...this.pipelineBase(),
      {
        $facet: {
          resumen: [
            {
              $group: {
                _id: null,
                total: { $sum: 1 },
                registrados: { $sum: { $cond: ['$registrado', 1, 0] } },
                conCompras: { $sum: { $cond: [{ $gt: ['$pedidosPagados', 0] }, 1, 0] } },
                recurrentes: { $sum: { $cond: [{ $gte: ['$pedidosPagados', 2] }, 1, 0] } },
                totalGastado: { $sum: '$totalGastado' },
              },
            },
          ],
          total: [...filtros, { $count: 'n' }],
          data: [...filtros, { $sort: this.orden(f.orden) }, { $skip: (f.page - 1) * f.limit }, { $limit: f.limit }],
        },
      },
    ];

    const [res] = await Pedido.aggregate(pipeline);
    const r = res?.resumen?.[0];
    const resumen: IResumenClientes = {
      total: r?.total ?? 0,
      registrados: r?.registrados ?? 0,
      invitados: (r?.total ?? 0) - (r?.registrados ?? 0),
      conCompras: r?.conCompras ?? 0,
      recurrentes: r?.recurrentes ?? 0,
      totalGastado: redondear(r?.totalGastado ?? 0),
    };

    return {
      data: (res?.data ?? []).map((c: Record<string, unknown>) => this.normalizar(c)),
      pagination: buildPagination(res?.total?.[0]?.n ?? 0, f.page, f.limit),
      resumen,
    };
  }

  /** Listado completo (con los mismos filtros) para exportar a CSV */
  async exportarCsv(f: Omit<IFiltrosClientes, 'page' | 'limit'>): Promise<string> {
    const filas = await Pedido.aggregate([
      ...this.pipelineBase(),
      ...(this.filtros(f) as PipelineStage[]),
      { $sort: this.orden(f.orden) },
      { $limit: MAX_EXPORTACION },
    ]);

    const fecha = (d?: Date | null) =>
      d ? new Date(d).toLocaleDateString('es-PE', { timeZone: 'America/Lima' }) : '';
    // Comillas y protección contra fórmulas al abrir en Excel
    const celda = (v: unknown) => {
      let s = v === null || v === undefined ? '' : String(v);
      if (/^[=+\-@]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };

    const cabecera = [
      'Correo', 'Nombre', 'Apellidos', 'Teléfono', 'Tipo doc.', 'N° documento', 'Registrado',
      'Fecha registro', 'Pedidos', 'Pedidos pagados', 'Total gastado (S/)', 'Ticket promedio (S/)',
      'Primer pedido', 'Último pedido',
    ];
    const lineas = filas.map((c: IClienteResumen) =>
      [
        c.email, c.nombre, c.apellidos, c.telefono, c.tipoDocumento, c.numeroDocumento,
        c.registrado ? 'Sí' : 'No', fecha(c.fechaRegistro), c.pedidos, c.pedidosPagados,
        c.totalGastado.toFixed(2), c.ticketPromedio.toFixed(2), fecha(c.primerPedido), fecha(c.ultimoPedido),
      ].map(celda).join(',')
    );

    return '﻿' + [cabecera.map(celda).join(','), ...lineas].join('\r\n');
  }

  async detalle(emailEntrada: string): Promise<IClienteDetalle> {
    const email = emailEntrada.trim().toLowerCase();
    const emailExacto = new RegExp(`^${escapeRegex(email)}$`, 'i');

    const usuario = await User.findOne({ email }).select('-password').lean();

    const condicionesPedido: Record<string, unknown>[] = [{ 'customerProfile.email': emailExacto }];
    if (usuario) condicionesPedido.push({ user: usuario._id });

    const pedidos = await Pedido.find({ $or: condicionesPedido })
      .sort({ createdAt: -1 })
      .select('codigoPedido orderNumber createdAt status payment.status payment.provider deliveryMethod items totalPrice cupon descuentoCupon shippingAddress customerProfile')
      .lean<IPedido[]>();

    const perfilPedido = pedidos[0]?.customerProfile;
    const numeroDocumento = usuario?.numeroDocumento || perfilPedido?.numeroDocumento;

    const condicionesVenta: Record<string, unknown>[] = [{ 'customerSnapshot.email': emailExacto }];
    if (usuario) condicionesVenta.push({ customer: usuario._id });
    if (numeroDocumento) condicionesVenta.push({ 'customerSnapshot.numeroDocumento': numeroDocumento });

    const ventas = await Sale.find({ $or: condicionesVenta, status: { $ne: SaleStatus.QUOTE } })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('receiptNumber receiptType createdAt status paymentMethod totalPrice')
      .lean();

    if (!usuario && pedidos.length === 0 && ventas.length === 0) {
      throw new AppError('No se encontró ningún cliente con ese correo', 404);
    }

    // ── Estadísticas ──
    const pagados = pedidos.filter(esPagado);
    const totalGastado = redondear(pagados.reduce((acc, p) => acc + (p.totalPrice || 0), 0));
    const ventasValidas = ventas.filter((v) => v.status === SaleStatus.COMPLETED);

    // ── Direcciones usadas (envíos) ──
    const direcciones = new Map<string, IDireccionCliente>();
    pedidos
      .filter((p) => p.deliveryMethod === 'shipping' && p.shippingAddress?.direccion)
      .forEach((p) => {
        const d = p.shippingAddress;
        const clave = [d.departamento, d.provincia, d.distrito, d.direccion, d.numero].join('|').toLowerCase();
        const actual = direcciones.get(clave);
        if (actual) {
          actual.usos += 1;
        } else {
          direcciones.set(clave, {
            departamento: d.departamento,
            provincia: d.provincia,
            distrito: d.distrito,
            direccion: d.direccion,
            numero: d.numero,
            referencia: (d as { referencia?: string }).referencia,
            usos: 1,
            ultimoUso: p.createdAt,
          });
        }
      });

    // ── Productos comprados (solo pedidos pagados) ──
    const productos = new Map<string, IProductoComprado>();
    pagados.forEach((p) =>
      p.items.forEach((item) => {
        const variante = item.variantAttributes ? Object.values(item.variantAttributes).join(' / ') : null;
        const clave = `${item.productId}|${item.variantId ?? ''}`;
        const actual = productos.get(clave);
        if (actual) {
          actual.cantidad += item.quantity;
          actual.total = redondear(actual.total + item.price * item.quantity);
        } else {
          productos.set(clave, {
            productId: String(item.productId),
            nombre: item.nombre,
            variante,
            cantidad: item.quantity,
            total: redondear(item.price * item.quantity),
          });
        }
      })
    );

    // ── Cupones usados ──
    const cupones = new Map<string, ICuponUsado>();
    pagados
      .filter((p) => p.cupon?.codigo)
      .forEach((p) => {
        const codigo = p.cupon!.codigo;
        const actual = cupones.get(codigo) ?? { codigo, usos: 0, descuentoTotal: 0 };
        actual.usos += 1;
        actual.descuentoTotal = redondear(actual.descuentoTotal + (p.descuentoCupon || p.cupon!.descuento || 0));
        cupones.set(codigo, actual);
      });

    const listaPedidos: IPedidoCliente[] = pedidos.slice(0, 100).map((p) => ({
      _id: String(p._id),
      codigoPedido: p.codigoPedido || null,
      orderNumber: p.orderNumber,
      createdAt: p.createdAt,
      status: p.status,
      paymentStatus: p.payment?.status,
      paymentProvider: p.payment?.provider,
      deliveryMethod: p.deliveryMethod,
      items: p.items?.reduce((acc, i) => acc + i.quantity, 0) ?? 0,
      totalPrice: p.totalPrice,
      cupon: p.cupon?.codigo ?? null,
    }));

    const ventasPos: IVentaPosCliente[] = ventas.map((v) => ({
      _id: String(v._id),
      receiptNumber: v.receiptNumber ?? null,
      receiptType: v.receiptType,
      createdAt: (v as unknown as { createdAt: Date }).createdAt,
      status: v.status,
      paymentMethod: v.paymentMethod,
      totalPrice: v.totalPrice,
    }));

    return {
      perfil: {
        email,
        nombre: usuario?.nombre ?? perfilPedido?.nombre ?? null,
        apellidos: usuario?.apellidos ?? perfilPedido?.apellidos ?? null,
        telefono: usuario?.telefono ?? perfilPedido?.telefono ?? null,
        tipoDocumento: usuario?.tipoDocumento ?? perfilPedido?.tipoDocumento ?? null,
        numeroDocumento: numeroDocumento ?? null,
        registrado: Boolean(usuario),
        userId: usuario ? String(usuario._id) : null,
        rol: usuario?.rol ?? null,
        cuentaActiva: usuario ? usuario.isActive !== false && !usuario.deletedAt : null,
        fechaRegistro: usuario ? (usuario as unknown as { createdAt?: Date }).createdAt ?? null : null,
      },
      estadisticas: {
        pedidos: pedidos.length,
        pedidosPagados: pagados.length,
        pedidosCancelados: pedidos.filter((p) => p.status === EstadoPedido.CANCELED).length,
        totalGastado,
        ticketPromedio: pagados.length ? redondear(totalGastado / pagados.length) : 0,
        primerPedido: pedidos.length ? pedidos[pedidos.length - 1].createdAt : null,
        ultimoPedido: pedidos[0]?.createdAt ?? null,
        comprasPos: ventasValidas.length,
        totalPos: redondear(ventasValidas.reduce((acc, v) => acc + (v.totalPrice || 0), 0)),
      },
      direcciones: [...direcciones.values()].sort((a, b) => b.usos - a.usos),
      productos: [...productos.values()].sort((a, b) => b.cantidad - a.cantidad).slice(0, 10),
      cupones: [...cupones.values()].sort((a, b) => b.usos - a.usos),
      pedidos: listaPedidos,
      ventasPos,
    };
  }
}

export const clientesService = new ClientesService();

