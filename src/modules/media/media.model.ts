// File: backend/src/modules/media/media.model.ts

import { Schema, model, Document } from 'mongoose';
import { MEDIA_FOLDERS, MEDIA_KINDS, MediaFolder, MediaKind } from './media.constants';

export interface IMedia extends Document {
    kind: MediaKind;
    folder: MediaFolder;
    /** Identificador del asset en el proveedor de almacenamiento. */
    providerId: string;
    /** URL segura y definitiva del archivo original. */
    url: string;
    /** Fotograma de portada (solo videos). */
    posterUrl?: string;
    format: string;
    mimeType: string;
    bytes: number;
    width?: number;
    height?: number;
    /** Duración en segundos (solo videos). */
    duration?: number;
    /** SHA-256 del contenido. Permite reutilizar un archivo ya subido. */
    checksum: string;
    originalName: string;
    title?: string;
    alt?: string;
    createdBy?: Schema.Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}

const mediaSchema = new Schema<IMedia>(
    {
        kind: { type: String, enum: MEDIA_KINDS, required: true, index: true },
        folder: { type: String, enum: MEDIA_FOLDERS, required: true, default: 'general' },
        providerId: { type: String, required: true, unique: true },
        url: { type: String, required: true, trim: true, unique: true },
        posterUrl: { type: String, trim: true },
        format: { type: String, required: true },
        mimeType: { type: String, required: true },
        bytes: { type: Number, required: true, min: 0 },
        width: { type: Number, min: 0 },
        height: { type: Number, min: 0 },
        duration: { type: Number, min: 0 },
        checksum: { type: String, required: true, unique: true },
        originalName: { type: String, required: true, trim: true, maxlength: 255 },
        title: { type: String, trim: true, maxlength: 200 },
        alt: { type: String, trim: true, maxlength: 300 },
        createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    { timestamps: true }
);

mediaSchema.index({ kind: 1, folder: 1, createdAt: -1 });
mediaSchema.index({ createdAt: -1 });
mediaSchema.index({ folder: 1, createdAt: -1 });
mediaSchema.index({ originalName: 1 });
mediaSchema.index({ bytes: -1 });

export const Media = model<IMedia>('Media', mediaSchema);
export default Media;
