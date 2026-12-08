// File: backend/src/modules/correos/correo.render.ts
//
// Arma el HTML del correo con la misma plantilla de marca que los correos de pedidos.
// La vista previa del panel y el envío usan esta misma función: lo que se ve es lo que llega.

import Product from '../../models/Product';
import { baseEmailTemplate, emailMiniatura, MARCA } from '../../emails/templates/baseEmailTemplate';
import { ContenidoCorreo } from './correo.schema';

interface ProductoCorreo {
  nombre: string;
  precio?: number;
  precioAntes?: number;
  /** Tiene variantes con precios distintos: se muestra "Desde" */
  desde?: boolean;
  imagen?: string;
  url: string;
}

const soles = (n: number) => `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const escapar = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Enlaces relativos ("/catalogo/iphone") se completan con el dominio de la tienda */
const absoluta = (u: string) => (u.startsWith('/') ? `${MARCA.sitio}${u}` : u);

/**
 * El mensaje viene del editor simple del panel. Se quitan scripts, estilos y atributos de
 * eventos, y se dan estilos en línea a las etiquetas (los clientes de correo ignoran CSS).
 */
function mensajeHtml(html: string): string {
  let limpio = html
    .replace(/<\s*(script|style|iframe|object|embed)[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
  // Texto sin etiquetas: cada línea en blanco separa párrafos
  if (!/<\w+/.test(limpio)) {
    limpio = limpio
      .split(/\n{2,}/)
      .map((p) => `<p>${escapar(p.trim()).replace(/\n/g, '<br />')}</p>`)
      .join('');
  }
  const p = `margin:0 0 14px; font-family:${MARCA.fuente}; font-size:15px; line-height:1.65; color:${MARCA.carbon};`;
  return limpio
    .replace(/<p(\s[^>]*)?>/gi, `<p style="${p}">`)
    .replace(/<h2(\s[^>]*)?>/gi, `<h2 style="margin:22px 0 10px; font-family:${MARCA.fuente}; font-size:19px; font-weight:700; color:${MARCA.negro};">`)
    .replace(/<ul(\s[^>]*)?>/gi, `<ul style="margin:0 0 14px; padding-left:20px; font-family:${MARCA.fuente}; font-size:15px; line-height:1.65; color:${MARCA.carbon};">`)
    .replace(/<a\s+href="([^"]*)"[^>]*>/gi, (_m, href: string) => `<a href="${absoluta(href)}" style="color:${MARCA.negro}; font-weight:600;">`);
}

async function cargarProductos(ids: string[]): Promise<ProductoCorreo[]> {
  if (ids.length === 0) return [];
  const docs = await Product.find({ _id: { $in: ids } })
    .select('nombre precio precioComparativo imagenes slug variants.precio variants.precioComparativo variants.imagenes')
    .lean();
  const porId = new Map(docs.map((d) => [String(d._id), d]));
  return ids
    .map((id) => porId.get(id))
    .filter(Boolean)
    .map((d: any) => {
      // Producto con variantes: el precio más bajo ("desde")
      const variantes = (d.variants ?? []).filter((v: any) => typeof v.precio === 'number');
      const masBarata = variantes.sort((a: any, b: any) => a.precio - b.precio)[0];
      const precio = typeof d.precio === 'number' ? d.precio : masBarata?.precio;
      const precioAntes = typeof d.precio === 'number' ? d.precioComparativo : masBarata?.precioComparativo;
      return {
        nombre: d.nombre,
        precio,
        precioAntes: precioAntes && precio && precioAntes > precio ? precioAntes : undefined,
        desde: typeof d.precio !== 'number' && new Set(variantes.map((v: any) => v.precio)).size > 1,
        imagen: d.imagenes?.[0] ?? masBarata?.imagenes?.[0],
        url: `${MARCA.sitio}/productos/${d.slug}`,
      };
    });
}

/** Tarjetas de producto en 2 columnas (1 en celular) */
function productosHtml(productos: ProductoCorreo[]): string {
  if (productos.length === 0) return '';
  const tarjeta = (p: ProductoCorreo) => `
    <td class="col-3" width="50%" valign="top" style="padding:6px;">
      <a href="${p.url}" target="_blank" style="text-decoration:none; color:${MARCA.negro};">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${MARCA.borde}; border-radius:16px;">
          <tr>
            <td align="center" style="padding:18px 18px 6px; background-color:${MARCA.fondo}; border-radius:16px 16px 0 0;">
              ${p.imagen
                ? `<img src="${p.imagen.includes('res.cloudinary.com') && p.imagen.includes('/upload/') ? p.imagen.replace('/upload/', '/upload/c_pad,w_400,h_400,b_rgb:f5f5f7,f_jpg,q_auto/') : p.imagen}" width="160" alt="" style="display:block; width:160px; max-width:100%; height:auto; margin:0 auto;" />`
                : emailMiniatura(undefined)}
            </td>
          </tr>
          <tr>
            <td style="padding:14px 16px 18px; font-family:${MARCA.fuente};">
              <p style="margin:0 0 6px; font-size:14px; font-weight:600; line-height:1.35; color:${MARCA.negro};">${escapar(p.nombre)}</p>
              ${p.precio !== undefined
                ? `<p style="margin:0; font-size:14px; color:${MARCA.negro};">
                     ${p.desde ? `<span style="font-size:12px; color:${MARCA.grisTexto};">Desde </span>` : ''}<strong>${soles(p.precio)}</strong>
                     ${p.precioAntes ? `<span style="margin-left:6px; font-size:12px; color:${MARCA.gris}; text-decoration:line-through;">${soles(p.precioAntes)}</span>` : ''}
                   </p>`
                : ''}
              <p style="margin:10px 0 0; font-size:13px; font-weight:600; color:${MARCA.negro};">Ver producto ›</p>
            </td>
          </tr>
        </table>
      </a>
    </td>`;

  const filas: string[] = [];
  for (let i = 0; i < productos.length; i += 2) {
    const par = productos.slice(i, i + 2);
    filas.push(`<tr>${par.map(tarjeta).join('')}${par.length === 1 ? '<td class="col-3" width="50%"></td>' : ''}</tr>`);
  }
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 6px;">
      ${filas.join('')}
    </table>`;
}

function cuponHtml(cupon?: { codigo: string; texto?: string }): string {
  if (!cupon?.codigo) return '';
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 6px;">
      <tr>
        <td align="center" style="border:2px dashed ${MARCA.plata}; border-radius:16px; padding:20px; font-family:${MARCA.fuente};">
          <p style="margin:0 0 6px; font-size:12px; font-weight:600; letter-spacing:1.2px; text-transform:uppercase; color:${MARCA.grisTexto};">Tu código</p>
          <p style="margin:0; font-size:26px; font-weight:800; letter-spacing:3px; color:${MARCA.negro};">${escapar(cupon.codigo.toUpperCase())}</p>
          ${cupon.texto ? `<p style="margin:8px 0 0; font-size:13px; color:${MARCA.grisTexto};">${escapar(cupon.texto)}</p>` : ''}
        </td>
      </tr>
    </table>`;
}

export async function renderCorreo(c: ContenidoCorreo): Promise<string> {
  const productos = await cargarProductos(c.productos ?? []);

  const imagen = c.imagenUrl
    ? `<img src="${c.imagenUrl}" width="504" alt="" style="display:block; width:100%; max-width:504px; height:auto; margin:0 auto 26px; border-radius:16px;" />`
    : '';

  const contenido = `
    ${imagen}
    ${c.mensaje ? mensajeHtml(c.mensaje) : ''}
    ${cuponHtml(c.cupon)}
    ${productosHtml(productos)}
  `;

  return baseEmailTemplate({
    eyebrow: c.etiqueta ? escapar(c.etiqueta) : undefined,
    title: escapar(c.titulo || 'Título del correo'),
    preheader: c.preheader,
    content: contenido,
    cta: c.boton?.texto && c.boton?.url ? { texto: escapar(c.boton.texto), url: absoluta(c.boton.url) } : undefined,
  });
}
