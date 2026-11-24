// File: backend/src/modules/media/media.storage.ts
// Abstracción del proveedor de almacenamiento. Hoy: Cloudinary.
// Para cambiar de proveedor basta con implementar MediaStorage y exportarlo en `mediaStorage`.

import cloudinary from '../../config/cloudinary';
import { MEDIA_ROOT_FOLDER, MediaFolder, MediaKind } from './media.constants';

export interface StoredAsset {
    providerId: string;
    url: string;
    posterUrl?: string;
    format: string;
    bytes: number;
    width?: number;
    height?: number;
    duration?: number;
}

export interface MediaStorage {
    upload(filePath: string, options: { kind: MediaKind; folder: MediaFolder }): Promise<StoredAsset>;
    destroy(providerId: string, kind: MediaKind): Promise<void>;
}

class CloudinaryStorage implements MediaStorage {
    async upload(filePath: string, { kind, folder }: { kind: MediaKind; folder: MediaFolder }): Promise<StoredAsset> {
        const result = await cloudinary.uploader.upload(filePath, {
            folder: `${MEDIA_ROOT_FOLDER}/${folder}`,
            resource_type: kind,
            use_filename: false,
            unique_filename: true,
            overwrite: false,
        });

        const asset: StoredAsset = {
            providerId: result.public_id,
            url: result.secure_url,
            format: result.format,
            bytes: result.bytes,
            width: result.width,
            height: result.height,
        };

        if (kind === 'video') {
            asset.duration = result.duration;
            // Fotograma de portada generado por el proveedor, en JPG.
            asset.posterUrl = cloudinary.url(result.public_id, {
                resource_type: 'video',
                format: 'jpg',
                secure: true,
            });
        }

        return asset;
    }

    async destroy(providerId: string, kind: MediaKind): Promise<void> {
        const result = await cloudinary.uploader.destroy(providerId, {
            resource_type: kind,
            invalidate: true,
        });
        // "not found" se considera éxito: el asset ya no existe remotamente.
        if (result.result !== 'ok' && result.result !== 'not found') {
            throw new Error(`Cloudinary no pudo eliminar el asset: ${result.result}`);
        }
    }
}

export const mediaStorage: MediaStorage = new CloudinaryStorage();
