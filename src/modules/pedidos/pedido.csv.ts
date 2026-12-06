// File: backend/src/modules/pedidos/pedido.csv.ts
//
// Exportación de pedidos a CSV con los mismos filtros del listado del panel.

import Pedido, { IPedido } from './pedido.model';
import { IPedidoQueryParams } from './pedido.interfaces';
import type { PedidoService } from './pedido.service';
import { generarCsv } from '../../utils/csv';

const MAX_EXPORTACION = 20000;

const ESTADO: Record<string, string> = {
  awaiting_payment: 'Esperando pago',
  processing: 'En preparación',
  shipped: 'Enviado',
  delivered: 'Entregado',
  canceled: 'Cancelado',
  paid_but_out_of_stock: 'Pagado sin stock',
};

const PAGO: Record<string, string> = {
  pending: 'Pendiente',
  approved: 'Pagado',
  rejected: 'Rechazado',
  refunded: 'Reembolsado',
};

const fechaHora = (d: Date) =>
  new Date(d).toLocaleString('es-PE', { timeZone: 'America/Lima', dateStyle: 'short', timeStyle: 'short' });
const dinero = (n?: number) => (Number(n) || 0).toFixed(2);

export async function exportarPedidosCsv(service: PedidoService, params: IPedidoQueryParams): Promise<string> {
  const pedidos = await Pedido.find(service.construirFiltroPedidos(params))
    .sort({ createdAt: -1 })
    .limit(MAX_EXPORTACION)
    .lean<IPedido[]>();

  return generarCsv<IPedido>(
    [
      { titulo: 'Código', valor: (p) => p.codigoPedido ?? '' },
      { titulo: 'N° de orden', valor: (p) => p.orderNumber },
      { titulo: 'Fecha', valor: (p) => fechaHora(p.createdAt) },
      { titulo: 'Estado', valor: (p) => ESTADO[p.status] ?? p.status },
      { titulo: 'Estado de pago', valor: (p) => PAGO[p.payment?.status] ?? p.payment?.status ?? '' },
      { titulo: 'Pasarela', valor: (p) => p.payment?.provider ?? '' },
      { titulo: 'Cliente', valor: (p) => `${p.customerProfile?.nombre ?? ''} ${p.customerProfile?.apellidos ?? ''}`.trim() },
      { titulo: 'Correo', valor: (p) => p.customerProfile?.email ?? '' },
      { titulo: 'Teléfono', valor: (p) => p.customerProfile?.telefono ?? '' },
      { titulo: 'Documento', valor: (p) => `${p.customerProfile?.tipoDocumento ?? ''} ${p.customerProfile?.numeroDocumento ?? ''}`.trim() },
      { titulo: 'Comprobante', valor: (p) => p.invoiceInfo?.type ?? '' },
      { titulo: 'Entrega', valor: (p) => (p.deliveryMethod === 'pickup' ? 'Recojo' : 'Envío') },
      { titulo: 'Departamento', valor: (p) => (p.deliveryMethod === 'shipping' ? p.shippingAddress?.departamento : '') ?? '' },
      { titulo: 'Provincia', valor: (p) => (p.deliveryMethod === 'shipping' ? p.shippingAddress?.provincia : '') ?? '' },
      { titulo: 'Distrito', valor: (p) => (p.deliveryMethod === 'shipping' ? p.shippingAddress?.distrito : '') ?? '' },
      {
        titulo: 'Productos',
        valor: (p) =>
          (p.items ?? [])
            .map((i) => {
              const variante = i.variantAttributes ? Object.values(i.variantAttributes).join(' / ') : '';
              return `${i.quantity} x ${i.nombre}${variante ? ` (${variante})` : ''}`;
            })
            .join(' | '),
      },
      { titulo: 'Unidades', valor: (p) => (p.items ?? []).reduce((acc, i) => acc + i.quantity, 0) },
      { titulo: 'Subtotal (sin IGV)', valor: (p) => dinero(p.subtotal) },
      { titulo: 'IGV', valor: (p) => dinero(p.igv) },
      { titulo: 'Envío', valor: (p) => dinero(p.shippingCost) },
      { titulo: 'Recargo', valor: (p) => dinero(p.recargoFinanciero) },
      { titulo: 'Descuento efectivo', valor: (p) => dinero(p.descuentoEfectivo) },
      { titulo: 'Cupón', valor: (p) => p.cupon?.codigo ?? '' },
      { titulo: 'Descuento cupón', valor: (p) => dinero(p.descuentoCupon) },
      { titulo: 'Total', valor: (p) => dinero(p.totalPrice) },
    ],
    pedidos
  );
}
