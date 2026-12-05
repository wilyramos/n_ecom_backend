// File: backend/src/emails/CuponEmailResend.ts

import { resend } from "../config/resend";
import { baseEmailTemplate } from "./templates/baseEmailTemplate";
import { ICupon, TipoCupon } from "../modules/cupon/cupon.model";

const FROM_EMAIL = 'neoshop <no-reply@neoshopimportaciones.com>';
const TIENDA_URL = 'https://www.neoshopimportaciones.com';

const escapeHtml = (value: string | undefined | null): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const formatDate = (date?: Date | string | null): string =>
  date ? new Date(date).toLocaleDateString("es-PE", { dateStyle: "medium", timeZone: "America/Lima" }) : "";

const textoDescuento = (cupon: Pick<ICupon, 'tipo' | 'valor'>): string =>
  cupon.tipo === TipoCupon.PORCENTAJE ? `${cupon.valor}% OFF` : `S/ ${cupon.valor.toFixed(2)} OFF`;

/** Tarjeta visual del cupón (tablas + estilos en línea para compatibilidad con clientes de correo) */
export function cuponVisualHtml(cupon: ICupon): string {
  const condiciones: string[] = [];
  if (cupon.montoMinimo > 0) condiciones.push(`Compra mínima S/ ${cupon.montoMinimo.toFixed(2)}`);
  if (cupon.fechaFin) condiciones.push(`Válido hasta el ${formatDate(cupon.fechaFin)}`);
  if (cupon.usosPorCliente) condiciones.push(`${cupon.usosPorCliente} uso(s) por cliente`);

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate; margin:24px 0;">
      <tr>
        <td style="background-color:#0a0a0a; border-radius:14px; padding:28px 24px; text-align:center;">
          <p style="margin:0 0 6px 0; font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#a1a1aa;">Cupón de descuento</p>
          <p style="margin:0 0 8px 0; font-size:38px; line-height:1.1; font-weight:800; color:#ffffff;">${escapeHtml(textoDescuento(cupon))}</p>
          ${cupon.descripcion ? `<p style="margin:0 0 18px 0; font-size:14px; color:#d4d4d8;">${escapeHtml(cupon.descripcion)}</p>` : ''}
          <table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto;">
            <tr>
              <td style="border:2px dashed #ffffff; border-radius:10px; padding:12px 26px;">
                <span style="font-family:'Courier New', monospace; font-size:24px; font-weight:700; letter-spacing:4px; color:#ffffff;">${escapeHtml(cupon.codigo)}</span>
              </td>
            </tr>
          </table>
          ${condiciones.length ? `<p style="margin:18px 0 0 0; font-size:12px; color:#a1a1aa;">${condiciones.map(escapeHtml).join(' · ')}</p>` : ''}
        </td>
      </tr>
    </table>`;
}

export class CuponEmail {
  /**
   * Envía el cupón diseñado a uno o varios correos (un correo por destinatario, para no exponer direcciones).
   */
  static async enviarCupon(
    cupon: ICupon,
    destinatarios: string[],
    mensaje?: string
  ): Promise<{ enviados: string[]; fallidos: string[] }> {
    const html = baseEmailTemplate({
      title: '🎁 Tienes un cupón de descuento',
      content: `
        ${mensaje ? `<p style="text-align:center; margin:0 0 8px 0;">${escapeHtml(mensaje).replace(/\n/g, '<br/>')}</p>` : ''}
        ${cuponVisualHtml(cupon)}
        <p style="text-align:center; font-size:14px; color:#52525b; margin:0 0 24px 0;">
          Ingresa el código en el checkout para aplicar tu descuento.
        </p>
        <div style="text-align:center;">
          <a href="${TIENDA_URL}" style="display:inline-block; background-color:#0a0a0a; color:#ffffff; text-decoration:none; padding:12px 28px; border-radius:8px; font-weight:600; font-size:14px;">Ir a la tienda</a>
        </div>`,
    });

    const resultados = await Promise.allSettled(
      destinatarios.map((to) =>
        resend.emails.send({
          from: FROM_EMAIL,
          to,
          subject: `Tu cupón ${cupon.codigo}: ${textoDescuento(cupon)} | NEOSHOP IMPORTACIONES`,
          html,
        }).then(({ error }) => {
          if (error) throw error;
        })
      )
    );

    const enviados: string[] = [];
    const fallidos: string[] = [];
    resultados.forEach((r, i) => {
      if (r.status === 'fulfilled') enviados.push(destinatarios[i]);
      else {
        fallidos.push(destinatarios[i]);
        console.error(`❌ [CuponEmail] Error enviando ${cupon.codigo} a ${destinatarios[i]}:`, r.reason);
      }
    });
    return { enviados, fallidos };
  }
}
