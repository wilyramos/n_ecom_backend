// File: backend/src/emails/templates/baseEmailTemplate.ts
//
// Plantilla base de todos los correos. HTML compatible con clientes de correo:
// tablas, estilos en línea, sin SVG ni CSS externo (Gmail, Outlook y Apple Mail).
// Estilo: sobrio y limpio, en la línea de una tienda de equipos Apple, con los colores
// de la marca (carbón #171411, negro #0a0a0a, grises #a0a0a0 / #cbcbcb / #f0f0f0).

/** Dominio público: las imágenes del correo deben ser URLs absolutas de producción */
const DOMINIO = 'https://www.neoshopimportaciones.com';
const SITIO = (process.env.FRONTEND_URL || DOMINIO).replace(/\/$/, '');

export const MARCA = {
  negro: '#0a0a0a',
  carbon: '#171411',
  gris: '#a0a0a0',
  grisTexto: '#6e6e73',
  plata: '#cbcbcb',
  borde: '#ececec',
  fondo: '#f5f5f7',
  fondoSuave: '#fafafa',
  blanco: '#ffffff',
  verde: '#1d8348',
  ambar: '#b45309',
  rojo: '#b91c1c',
  fuente:
    "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Helvetica Neue', Helvetica, Arial, sans-serif",
  logoClaro: `${DOMINIO}/email/logo-claro.png`,
  logoOscuro: `${DOMINIO}/email/logo-oscuro.png`,
  sitio: SITIO,
} as const;

type EmailTemplateParams = {
  title: string;
  content: string;
  /** Texto que muestran las bandejas junto al asunto (no se ve dentro del correo) */
  preheader?: string;
  /** Etiqueta pequeña sobre el título, p. ej. "Pedido #10015" */
  eyebrow?: string;
  /** Botón principal debajo del contenido */
  cta?: { texto: string; url: string };
};

const escapar = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ─── Piezas reutilizables para el contenido de los correos ───────────────────

/** Botón "píldora" negro, al estilo de la tienda */
export function emailBoton(texto: string, url: string, variante: 'oscuro' | 'claro' = 'oscuro'): string {
  const oscuro = variante === 'oscuro';
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;">
    <tr>
      <td align="center" bgcolor="${oscuro ? MARCA.negro : MARCA.blanco}" style="border-radius:980px; ${oscuro ? '' : `border:1px solid ${MARCA.plata};`}">
        <a href="${url}" target="_blank"
           style="display:inline-block; padding:14px 30px; font-family:${MARCA.fuente}; font-size:15px; font-weight:600; line-height:1; color:${oscuro ? MARCA.blanco : MARCA.negro}; text-decoration:none; border-radius:980px; letter-spacing:-0.1px;">
          ${texto}
        </a>
      </td>
    </tr>
  </table>`;
}

/**
 * Miniatura de producto de 60 px. Las imágenes de Cloudinary se piden ya cuadradas
 * (Gmail y Outlook no soportan object-fit); sin imagen, un recuadro neutro.
 */
export function emailMiniatura(url?: string): string {
  const caja = `width:60px; height:60px; border-radius:12px; background-color:${MARCA.fondo}; border:1px solid ${MARCA.borde};`;
  if (!url || !url.startsWith('https://')) {
    return `<div style="${caja}"></div>`;
  }
  const src = url.includes('res.cloudinary.com') && url.includes('/upload/')
    ? url.replace('/upload/', '/upload/c_pad,w_120,h_120,b_white,f_jpg,q_auto/')
    : url;
  return `<img src="${src}" width="60" height="60" alt="" style="display:block; ${caja}" />`;
}

/** Recuadro gris claro para agrupar información */
export function emailTarjeta(html: string, opciones: { acento?: string } = {}): string {
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">
    <tr>
      <td style="background-color:${MARCA.fondoSuave}; border:1px solid ${MARCA.borde}; ${opciones.acento ? `border-left:3px solid ${opciones.acento};` : ''} border-radius:14px; padding:18px 20px; font-family:${MARCA.fuente}; font-size:14px; line-height:1.6; color:${MARCA.carbon};">
        ${html}
      </td>
    </tr>
  </table>`;
}

/** Etiqueta de estado (En preparación, Enviado…) */
export function emailEtiqueta(texto: string, color: string = MARCA.negro): string {
  return `<span style="display:inline-block; padding:5px 12px; border-radius:980px; background-color:${color}; color:${MARCA.blanco}; font-family:${MARCA.fuente}; font-size:11px; font-weight:600; letter-spacing:0.6px; text-transform:uppercase;">${texto}</span>`;
}

/** Fila "etiqueta ……… valor" para resúmenes */
export function emailFilaDato(etiqueta: string, valor: string, destacado = false): string {
  return `
  <tr>
    <td style="padding:6px 0; font-family:${MARCA.fuente}; font-size:${destacado ? '16px' : '14px'}; color:${destacado ? MARCA.negro : MARCA.grisTexto}; ${destacado ? 'font-weight:600;' : ''}">${etiqueta}</td>
    <td align="right" style="padding:6px 0; font-family:${MARCA.fuente}; font-size:${destacado ? '18px' : '14px'}; color:${MARCA.negro}; font-weight:${destacado ? '700' : '500'}; white-space:nowrap;">${valor}</td>
  </tr>`;
}

// ─── Plantilla ───────────────────────────────────────────────────────────────

export function baseEmailTemplate({ title, content, preheader, eyebrow, cta }: EmailTemplateParams): string {
  const anio = new Date().getFullYear();
  const pre = preheader ? escapar(preheader) : '';

  const beneficio = (titulo: string, detalle: string) => `
    <td class="col-3" width="33%" valign="top" align="center" style="padding:0 6px;">
      <p style="margin:0; font-family:${MARCA.fuente}; font-size:13px; font-weight:600; color:${MARCA.negro}; letter-spacing:-0.1px;">${titulo}</p>
      <p style="margin:2px 0 0; font-family:${MARCA.fuente}; font-size:12px; color:${MARCA.grisTexto};">${detalle}</p>
    </td>`;

  return `<!DOCTYPE html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${escapar(title.replace(/<[^>]+>/g, ''))}</title>
  <!--[if mso]>
  <noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
  <style>td, p, a, span, h1 { font-family: Arial, Helvetica, sans-serif !important; }</style>
  <![endif]-->
  <style>
    body { margin:0 !important; padding:0 !important; width:100% !important; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
    img { border:0; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }
    a { color:${MARCA.negro}; }
    @media only screen and (max-width: 620px) {
      .contenedor { width:100% !important; }
      .px { padding-left:22px !important; padding-right:22px !important; }
      .titulo { font-size:24px !important; line-height:30px !important; }
      .col-3 { display:block !important; width:100% !important; padding:8px 0 !important; }
      .oculto-movil { display:none !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:${MARCA.fondo};">
  <!-- Texto de vista previa en la bandeja -->
  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:${MARCA.fondo}; opacity:0;">
    ${pre}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${MARCA.fondo}" style="background-color:${MARCA.fondo};">
    <tr>
      <td align="center" style="padding:28px 12px 40px;">

        <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
        <table role="presentation" class="contenedor" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px; max-width:600px;">

          <!-- Cabecera -->
          <tr>
            <td align="center" bgcolor="${MARCA.negro}" style="background-color:${MARCA.negro}; border-radius:22px 22px 0 0; padding:34px 24px 28px;">
              <a href="${MARCA.sitio}" target="_blank" style="text-decoration:none;">
                <img src="${MARCA.logoClaro}" width="190" alt="Neoshop Importaciones"
                     style="display:block; width:190px; max-width:190px; height:auto; margin:0 auto; color:${MARCA.blanco}; font-family:${MARCA.fuente}; font-size:22px; font-weight:700;" />
              </a>
              <p style="margin:14px 0 0; font-family:${MARCA.fuente}; font-size:12px; letter-spacing:2px; text-transform:uppercase; color:${MARCA.gris};">
                Especialistas en Apple
              </p>
            </td>
          </tr>

          <!-- Cuerpo -->
          <tr>
            <td class="px" bgcolor="${MARCA.blanco}" style="background-color:${MARCA.blanco}; padding:44px 48px 40px;">
              ${eyebrow ? `<p style="margin:0 0 10px; text-align:center; font-family:${MARCA.fuente}; font-size:12px; font-weight:600; letter-spacing:1.4px; text-transform:uppercase; color:${MARCA.grisTexto};">${eyebrow}</p>` : ''}
              <h1 class="titulo" style="margin:0 0 26px; text-align:center; font-family:${MARCA.fuente}; font-size:30px; line-height:36px; font-weight:700; letter-spacing:-0.6px; color:${MARCA.negro};">
                ${title}
              </h1>
              <div style="font-family:${MARCA.fuente}; font-size:15px; line-height:1.65; color:${MARCA.carbon};">
                ${content}
              </div>
              ${cta ? `<div style="padding-top:30px;">${emailBoton(cta.texto, cta.url)}</div>` : ''}
            </td>
          </tr>

          <!-- Beneficios -->
          <tr>
            <td class="px" bgcolor="${MARCA.blanco}" style="background-color:${MARCA.blanco}; padding:0 48px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${MARCA.borde};">
                <tr>
                  <td style="padding:26px 0 30px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        ${beneficio('Envío gratis', 'A todo el Perú')}
                        ${beneficio('Equipos Apple', 'Originales')}
                        ${beneficio('Asesoría', 'Antes y después de tu compra')}
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Pie -->
          <tr>
            <td align="center" bgcolor="${MARCA.fondoSuave}" style="background-color:${MARCA.fondoSuave}; border-top:1px solid ${MARCA.borde}; border-radius:0 0 22px 22px; padding:28px 32px 30px;">
              <a href="${MARCA.sitio}" target="_blank" style="text-decoration:none;">
                <img src="${MARCA.logoOscuro}" width="96" alt="Neoshop"
                     style="display:block; width:96px; height:auto; margin:0 auto 14px; color:${MARCA.negro}; font-family:${MARCA.fuente}; font-size:14px; font-weight:700;" />
              </a>
              <p style="margin:0 0 12px; font-family:${MARCA.fuente}; font-size:13px;">
                <a href="${MARCA.sitio}" target="_blank" style="color:${MARCA.negro}; text-decoration:none; font-weight:600;">Visitar la tienda</a>
                <span style="color:${MARCA.plata};">&nbsp;&nbsp;·&nbsp;&nbsp;</span>
                <a href="${MARCA.sitio}/track-order" target="_blank" style="color:${MARCA.negro}; text-decoration:none; font-weight:600;">Seguir mi pedido</a>
              </p>
              <p style="margin:0; font-family:${MARCA.fuente}; font-size:12px; line-height:1.6; color:${MARCA.gris};">
                © ${anio} Neoshop Importaciones · Lima, Perú<br />
                Este correo se envió automáticamente; por favor no lo respondas.
              </p>
              <p style="margin:10px 0 0; font-family:${MARCA.fuente}; font-size:11px; line-height:1.5; color:${MARCA.plata};">
                Apple, iPhone, iPad, Mac, Apple Watch y AirPods son marcas de Apple Inc.<br class="oculto-movil" />
                Neoshop es un distribuidor independiente.
              </p>
            </td>
          </tr>

        </table>
        <!--[if mso]></td></tr></table><![endif]-->

      </td>
    </tr>
  </table>
</body>
</html>`;
}
