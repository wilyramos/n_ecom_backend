// File: backend/src/modules/media/media.detect.ts
// Detección del tipo real de archivo leyendo su firma binaria (magic bytes).
// No confiamos en el mimetype ni en la extensión que envía el cliente.

import fs from 'fs';
import crypto from 'crypto';
import { DetectedFormat, MIME_BY_FORMAT } from './media.constants';

const HEADER_BYTES = 32;

const ascii = (buf: Buffer, start: number, end: number) => buf.toString('ascii', start, end);

const detectFromHeader = (b: Buffer): DetectedFormat | null => {
    // JPEG
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
        return { kind: 'image', format: 'jpg', mimeType: MIME_BY_FORMAT.jpg };
    }
    // PNG
    if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === 'PNG') {
        return { kind: 'image', format: 'png', mimeType: MIME_BY_FORMAT.png };
    }
    // GIF
    if (b.length >= 6 && (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a')) {
        return { kind: 'image', format: 'gif', mimeType: MIME_BY_FORMAT.gif };
    }
    // WEBP (RIFF....WEBP)
    if (b.length >= 12 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') {
        return { kind: 'image', format: 'webp', mimeType: MIME_BY_FORMAT.webp };
    }
    // WEBM / Matroska
    if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
        return { kind: 'video', format: 'webm', mimeType: MIME_BY_FORMAT.webm };
    }
    // ISO BMFF (AVIF, MP4, MOV): "ftyp" en el offset 4
    if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') {
        const brand = ascii(b, 8, 12);
        if (brand === 'avif' || brand === 'avis') {
            return { kind: 'image', format: 'avif', mimeType: MIME_BY_FORMAT.avif };
        }
        if (brand === 'qt  ') {
            return { kind: 'video', format: 'mov', mimeType: MIME_BY_FORMAT.mov };
        }
        const mp4Brands = ['isom', 'iso2', 'iso5', 'iso6', 'mp41', 'mp42', 'M4V ', 'M4VH', 'avc1', 'dash'];
        if (mp4Brands.includes(brand)) {
            return { kind: 'video', format: 'mp4', mimeType: MIME_BY_FORMAT.mp4 };
        }
    }
    return null;
};

/** Lee la cabecera del archivo y devuelve su formato, o null si no es un tipo permitido. */
export const detectMediaFormat = async (filePath: string): Promise<DetectedFormat | null> => {
    const handle = await fs.promises.open(filePath, 'r');
    try {
        const buffer = Buffer.alloc(HEADER_BYTES);
        const { bytesRead } = await handle.read(buffer, 0, HEADER_BYTES, 0);
        return detectFromHeader(buffer.subarray(0, bytesRead));
    } finally {
        await handle.close();
    }
};

/** SHA-256 en streaming: no carga el archivo completo en memoria. */
export const sha256File = (filePath: string): Promise<string> =>
    new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        fs.createReadStream(filePath)
            .on('data', (chunk) => hash.update(chunk))
            .on('end', () => resolve(hash.digest('hex')))
            .on('error', reject);
    });
