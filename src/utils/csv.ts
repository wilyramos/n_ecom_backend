// File: backend/src/utils/csv.ts
//
// CSV sin dependencias, pensado para abrirse y editarse en Excel:
// - Exporta con BOM UTF-8 (tildes correctas en Excel) y protege contra fórmulas.
// - Importa con separador "," o ";" (Excel en español guarda con ";"), comillas
//   dobles, saltos de línea dentro de comillas y BOM.

export type FilaCsv = Record<string, string>;

/** Convierte un valor a celda CSV segura */
function celda(valor: unknown): string {
  let texto = valor === null || valor === undefined ? '' : String(valor);
  // Evita que Excel ejecute el contenido como fórmula (=, +, -, @ al inicio)
  if (/^[=+\-@\t\r]/.test(texto) && !/^-?\d+([.,]\d+)?$/.test(texto)) texto = `'${texto}`;
  return `"${texto.replace(/"/g, '""')}"`;
}

/** Genera un CSV (con BOM) a partir de columnas y filas */
export function generarCsv<T>(columnas: { titulo: string; valor: (fila: T) => unknown }[], filas: T[]): string {
  const cabecera = columnas.map((c) => celda(c.titulo)).join(',');
  const cuerpo = filas.map((f) => columnas.map((c) => celda(c.valor(f))).join(','));
  return '﻿' + [cabecera, ...cuerpo].join('\r\n');
}

/** Detecta el separador mirando la primera línea (fuera de comillas) */
function detectarSeparador(texto: string): ',' | ';' {
  let comas = 0;
  let puntosYComa = 0;
  let enComillas = false;
  for (const c of texto) {
    if (c === '"') enComillas = !enComillas;
    else if (!enComillas && (c === '\n' || c === '\r')) break;
    else if (!enComillas && c === ',') comas++;
    else if (!enComillas && c === ';') puntosYComa++;
  }
  return puntosYComa > comas ? ';' : ',';
}

/** Normaliza un encabezado: minúsculas, sin tildes, espacios a "_" ("Precio comparativo" → "precio_comparativo") */
export const normalizarEncabezado = (titulo: string) =>
  titulo
    .replace(/^﻿/, '')
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

/**
 * Lee un CSV y devuelve filas como objetos con encabezados normalizados.
 * Ignora filas totalmente vacías. Quita el apóstrofo de protección contra fórmulas.
 */
export function parsearCsv(textoEntrada: string): { encabezados: string[]; filas: FilaCsv[] } {
  const texto = textoEntrada.replace(/^﻿/, '');
  const sep = detectarSeparador(texto);
  const registros: string[][] = [];
  let actual: string[] = [];
  let campo = '';
  let enComillas = false;

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (enComillas) {
      if (c === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          enComillas = false;
        }
      } else {
        campo += c;
      }
    } else if (c === '"') {
      enComillas = true;
    } else if (c === sep) {
      actual.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      actual.push(campo);
      registros.push(actual);
      actual = [];
      campo = '';
    } else {
      campo += c;
    }
  }
  if (campo !== '' || actual.length > 0) {
    actual.push(campo);
    registros.push(actual);
  }

  const [cabecera = [], ...resto] = registros;
  const encabezados = cabecera.map(normalizarEncabezado);
  const filas = resto
    .filter((r) => r.some((v) => v.trim() !== ''))
    .map((r) =>
      Object.fromEntries(
        encabezados.map((h, i) => [h, (r[i] ?? '').trim().replace(/^'(?=[=+\-@])/, '')])
      )
    );
  return { encabezados, filas };
}

/** Número de una celda ("1,234.50", "1234,5", "S/ 99") o null si está vacía; NaN si no es válido */
export function numeroDeCelda(valor: string | undefined): number | null {
  if (valor === undefined || valor.trim() === '') return null;
  let v = valor.replace(/S\/|\s/gi, '');
  // "1.234,50" (formato peruano/europeo) → 1234.50
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(v)) v = v.replace(/\./g, '').replace(',', '.');
  // "1,234.50" → 1234.50
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(v)) v = v.replace(/,/g, '');
  // "1234,5" → 1234.5
  else v = v.replace(',', '.');
  return Number(v);
}

/** "si/sí/true/1/activo" → true, "no/false/0/inactivo" → false, vacío → null, otro → undefined (inválido) */
export function booleanoDeCelda(valor: string | undefined): boolean | null | undefined {
  if (valor === undefined || valor.trim() === '') return null;
  const v = normalizarEncabezado(valor);
  if (['si', 'true', '1', 'activo', 'yes', 'x'].includes(v)) return true;
  if (['no', 'false', '0', 'inactivo'].includes(v)) return false;
  return undefined;
}
