// File: backend/src/modules/notificaciones/notificaciones.service.ts
//
// Notificaciones del panel admin. No se guardan en base de datos: se calculan al vuelo
// a partir de lo que hoy necesita atención (pedidos por preparar, pedidos pagados sin
// stock, reclamos pendientes y stock agotado/bajo). El "leído" lo maneja el frontend.

import Pedido, { EstadoPedido } from '../pedidos/pedido.model';
import Claim from '../claim/claim.model';
import { InventoryService } from '../inventory/inventory.service';
import { Permiso } from '../roles/roles.permisos';

export type TipoNotificacion = 'pedido' | 'pedido_sin_stock' | 'reclamo' | 'stock_agotado' | 'stock_bajo';
export type PrioridadNotificacion = 'alta' | 'normal';

export interface INotificacion {
  /** Estable mientras la situación no cambie (el frontend lo usa para marcar leídas) */
  id: string;
  tipo: TipoNotificacion;
  prioridad: PrioridadNotificacion;
  titulo: string;
  mensaje: string;
  fecha: Date;
  href: string;
}

export interface IRespuestaNotificaciones {
  items: INotificacion[];
  resumen: {
    pedidosPorPreparar: number;
    pedidosSinStock: number;
    reclamosPendientes: number;
    stockAgotado: number;
    stockBajo: number;
    /** false si el usuario no tiene "inventario.ver" (los conteos de stock van en 0) */
    incluyeStock: boolean;
    /** Fecha del pedido por preparar más antiguo (null si no hay) */
    pedidoMasAntiguo: Date | null;
    /** Fecha del reclamo pendiente más antiguo (null si no hay) */
    reclamoMasAntiguo: Date | null;
  };
}

/** Pedidos pagados de los últimos días que se listan uno por uno */
const DIAS_PEDIDOS = 15;
const MAX_POR_TIPO = 10;
const UMBRAL_STOCK = 5;

const formatoSoles = (n: number) =>
  `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export class NotificacionesService {
  static async listar(permisos: Permiso[]): Promise<IRespuestaNotificaciones> {
    const desde = new Date(Date.now() - DIAS_PEDIDOS * 24 * 60 * 60 * 1000);
    const verInventario = permisos.includes('inventario.ver');

    const [
      pedidosPorPreparar,
      totalPorPreparar,
      pedidosSinStock,
      totalSinStock,
      reclamos,
      totalReclamos,
      stock,
      pedidoAntiguo,
      reclamoAntiguo,
    ] = await Promise.all([
      Pedido.find({ status: EstadoPedido.PROCESSING, createdAt: { $gte: desde } })
        .sort({ createdAt: -1 })
        .limit(MAX_POR_TIPO)
        .select('orderNumber codigoPedido customerProfile.nombre customerProfile.apellidos totalPrice deliveryMethod createdAt payment.paidAt')
        .lean(),
      Pedido.countDocuments({ status: EstadoPedido.PROCESSING }),
      Pedido.find({ status: EstadoPedido.PAID_BUT_OUT_OF_STOCK })
        .sort({ createdAt: -1 })
        .limit(MAX_POR_TIPO)
        .select('orderNumber codigoPedido customerProfile.nombre customerProfile.apellidos createdAt updatedAt')
        .lean(),
      Pedido.countDocuments({ status: EstadoPedido.PAID_BUT_OUT_OF_STOCK }),
      Claim.find({ 'resolution.estado': 'Pendiente' })
        .sort({ createdAt: -1 })
        .limit(MAX_POR_TIPO)
        .select('correlativo consumer.nombres detail.tipoReclamo createdAt')
        .lean(),
      Claim.countDocuments({ 'resolution.estado': 'Pendiente' }),
      verInventario
        ? InventoryService.listarStock({
            page: 1,
            limit: 1,
            umbral: UMBRAL_STOCK,
            orden: 'stock_asc',
            incluirInactivos: false,
          })
        : Promise.resolve(null),
      Pedido.findOne({ status: EstadoPedido.PROCESSING }).sort({ createdAt: 1 }).select('createdAt').lean(),
      Claim.findOne({ 'resolution.estado': 'Pendiente' }).sort({ createdAt: 1 }).select('createdAt').lean(),
    ]);

    const items: INotificacion[] = [];

    for (const p of pedidosSinStock) {
      const cliente = `${p.customerProfile?.nombre ?? ''} ${p.customerProfile?.apellidos ?? ''}`.trim();
      items.push({
        id: `pedido-sin-stock-${p._id}`,
        tipo: 'pedido_sin_stock',
        prioridad: 'alta',
        titulo: `Pedido ${p.orderNumber} pagado sin stock`,
        mensaje: cliente ? `${cliente} pagó, pero no hay unidades suficientes.` : 'Pagado, pero no hay unidades suficientes.',
        fecha: p.updatedAt ?? p.createdAt,
        href: `/admin/pedidos/${p._id}`,
      });
    }

    for (const p of pedidosPorPreparar) {
      const cliente = `${p.customerProfile?.nombre ?? ''} ${p.customerProfile?.apellidos ?? ''}`.trim();
      const entrega = p.deliveryMethod === 'pickup' ? 'recojo en tienda' : 'envío';
      items.push({
        id: `pedido-${p._id}`,
        tipo: 'pedido',
        prioridad: 'normal',
        titulo: `Nuevo pedido ${p.orderNumber}`,
        mensaje: `${cliente || 'Cliente'} · ${formatoSoles(p.totalPrice ?? 0)} · ${entrega}`,
        fecha: p.payment?.paidAt ?? p.createdAt,
        href: `/admin/pedidos/${p._id}`,
      });
    }

    for (const c of reclamos) {
      items.push({
        id: `reclamo-${c._id}`,
        tipo: 'reclamo',
        prioridad: 'alta',
        titulo: `${c.detail?.tipoReclamo ?? 'Reclamo'} ${c.correlativo} pendiente`,
        mensaje: c.consumer?.nombres ? `De ${c.consumer.nombres}. Tiene plazo legal de respuesta.` : 'Tiene plazo legal de respuesta.',
        fecha: c.createdAt,
        href: `/admin/claims/${c._id}`,
      });
    }

    const ahora = new Date();
    const stockAgotado = stock?.resumen.agotados ?? 0;
    const stockBajo = stock?.resumen.bajos ?? 0;

    // Una sola alerta por estado; el id incluye la cantidad para que vuelva a
    // aparecer como no leída cuando cambia.
    if (stockAgotado > 0) {
      items.push({
        id: `stock-agotado-${stockAgotado}`,
        tipo: 'stock_agotado',
        prioridad: 'alta',
        titulo: `${stockAgotado} ${stockAgotado === 1 ? 'producto agotado' : 'productos agotados'}`,
        mensaje: 'Productos activos sin unidades disponibles.',
        fecha: ahora,
        href: '/admin/inventario?estado=agotado',
      });
    }
    if (stockBajo > 0) {
      items.push({
        id: `stock-bajo-${stockBajo}`,
        tipo: 'stock_bajo',
        prioridad: 'normal',
        titulo: `${stockBajo} con stock bajo`,
        mensaje: `Quedan ${UMBRAL_STOCK} unidades o menos.`,
        fecha: ahora,
        href: '/admin/inventario?estado=bajo',
      });
    }

    items.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

    return {
      items,
      resumen: {
        pedidosPorPreparar: totalPorPreparar,
        pedidosSinStock: totalSinStock,
        reclamosPendientes: totalReclamos,
        stockAgotado,
        stockBajo,
        incluyeStock: verInventario,
        pedidoMasAntiguo: pedidoAntiguo?.createdAt ?? null,
        reclamoMasAntiguo: reclamoAntiguo?.createdAt ?? null,
      },
    };
  }
}
