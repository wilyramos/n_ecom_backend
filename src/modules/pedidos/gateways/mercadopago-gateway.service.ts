import { IPaymentGatewayService, PaymentGatewayResult } from './payment-gateway.interface';
import { IPedido } from '../pedido.model';
import { CrearPedidoInput } from '../pedido.schema';
import { preference } from '../../../utils/mercadopago';

/** Máximo de cuotas sin intereses que se ofrecen en Mercado Pago Checkout Pro */
export const MP_MAX_CUOTAS = 12;

type MPItem = {
    id: string;
    title: string;
    quantity: number;
    unit_price: number;
    currency_id: string;
};

export class MercadoPagoGatewayService implements IPaymentGatewayService {
    readonly providerName = 'mercadopago';

    async crearPreferencia(pedido: IPedido, data: CrearPedidoInput): Promise<PaymentGatewayResult> {
        const items = this.construirItems(pedido, data);

        const prefResponse = await preference.create({
            body: {
                items,
                payer: {
                    name: data.customerProfile.nombre,
                    surname: data.customerProfile.apellidos,
                    email: data.customerProfile.email,
                },
                back_urls: {
                    success: `${process.env.FRONTEND_URL}/checkout-result/success/${pedido.orderNumber}`,
                    failure: `${process.env.FRONTEND_URL}/checkout-result/failure?order=${pedido.orderNumber}`,
                    pending: `${process.env.FRONTEND_URL}/checkout-result/pending`,
                },
                auto_return: 'approved',
                external_reference: pedido.orderNumber,
                notification_url: process.env.BACKEND_URL
                    ? `${process.env.BACKEND_URL}/api/webhooks/mercadopago`
                    : undefined,
                payment_methods: {
                    installments: MP_MAX_CUOTAS,
                },
            },
        });

        return {
            initPoint: prefResponse.init_point || null,
            gatewayOrderId: prefResponse.id,
        };
    }

    /**
     * Arma los ítems que cobra Mercado Pago. La suma debe coincidir con `pedido.totalPrice`,
     * que ya incluye el recargo financiero (12%) y los descuentos (cupón / efectivo).
     * Si los ítems detallados no suman el total (hay descuentos, que MP no admite como
     * precio negativo), se envía una sola línea con el total del pedido.
     */
    private construirItems(pedido: IPedido, data: CrearPedidoInput): MPItem[] {
        const detallados: MPItem[] = data.items.map((item) => ({
            id: item.productId.toString(),
            title: item.nombre,
            quantity: item.quantity,
            unit_price: item.price,
            currency_id: 'PEN',
        }));

        if (pedido.shippingCost > 0) {
            detallados.push({
                id: 'ENVIO',
                title: 'Envío',
                quantity: 1,
                unit_price: pedido.shippingCost,
                currency_id: 'PEN',
            });
        }

        if (pedido.recargoFinanciero > 0) {
            detallados.push({
                id: 'RECARGO',
                title: 'Recargo financiero Mercado Pago',
                quantity: 1,
                unit_price: pedido.recargoFinanciero,
                currency_id: 'PEN',
            });
        }

        const sumaDetallada = detallados.reduce((acc, it) => acc + it.unit_price * it.quantity, 0);
        if (Math.abs(sumaDetallada - pedido.totalPrice) <= 0.005) {
            return detallados;
        }

        return [
            {
                id: pedido.orderNumber,
                title: `Pedido NeoShop ${pedido.codigoPedido || pedido.orderNumber}`,
                quantity: 1,
                unit_price: pedido.totalPrice,
                currency_id: 'PEN',
            },
        ];
    }
}
