// File: backend/src/modules/section/section.model.ts

import { Schema, model, Document, Types } from 'mongoose';

export type SectionType = 'featured_collections' | 'product_grid' | 'rich_text' | 'image_gallery';

export interface ISectionBlock {
    title?: string;
    subtitle?: string;
    imageUrl?: string;
    /** Imagen alternativa solo para celulares (opcional) */
    imagenMovil?: string;
    linkTo?: string;
    /** Texto del botón sobre la imagen (opcional) */
    botonTexto?: string;
    productId?: Types.ObjectId;
}

/** Límite de bloques por sección */
export const MAX_BLOQUES_SECCION = 12;

export const PROPORCIONES = ['27/9', '21/9', '16/9', '4/3', '1/1', '3/4'] as const;

/** Ajustes de presentación. Todos opcionales: sin valor se usa el aspecto de siempre. */
export interface ISectionSettings {
    bodyText?: string;
    gridColumns?: number;
    showTitle?: boolean;
    subtitulo?: string;
    verTodoTexto?: string;
    verTodoUrl?: string;
    columnasMovil?: 1 | 2;
    modoMovil?: 'grilla' | 'carrusel';
    proporcion?: (typeof PROPORCIONES)[number];
    ajusteImagen?: 'auto' | 'cubrir' | 'contener';
    textoPosicion?: 'abajo' | 'centro' | 'oculto';
    espaciado?: 'compacto' | 'normal' | 'amplio';
    fondo?: 'ninguno' | 'gris' | 'oscuro';
    ancho?: 'contenido' | 'completo';
    alineacion?: 'izquierda' | 'centro';
}

export interface ISection extends Document {
    title: string;              
    slug: string;               
    type: SectionType;
    order: number;
    isActive: boolean;
    settings: ISectionSettings;
    blocks: ISectionBlock[];
    createdAt: Date;
    updatedAt: Date;
}

const SectionSchema = new Schema<ISection>({
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    type: {
        type: String,
        required: true,
        enum: ['featured_collections', 'product_grid', 'rich_text', 'image_gallery']
    },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    settings: {
        bodyText: { type: String },
        gridColumns: { type: Number, default: 4 },
        showTitle: { type: Boolean, default: true },
        subtitulo: { type: String, trim: true, maxlength: 200 },
        verTodoTexto: { type: String, trim: true, maxlength: 40 },
        verTodoUrl: { type: String, trim: true, maxlength: 500 },
        columnasMovil: { type: Number, enum: [1, 2] },
        modoMovil: { type: String, enum: ['grilla', 'carrusel'] },
        proporcion: { type: String, enum: PROPORCIONES },
        ajusteImagen: { type: String, enum: ['auto', 'cubrir', 'contener'] },
        textoPosicion: { type: String, enum: ['abajo', 'centro', 'oculto'] },
        espaciado: { type: String, enum: ['compacto', 'normal', 'amplio'] },
        fondo: { type: String, enum: ['ninguno', 'gris', 'oscuro'] },
        ancho: { type: String, enum: ['contenido', 'completo'] },
        alineacion: { type: String, enum: ['izquierda', 'centro'] },
    },
    blocks: {
        type: [{
            title: { type: String, trim: true },
            subtitle: { type: String, trim: true },
            imageUrl: { type: String },
            imagenMovil: { type: String },
            linkTo: { type: String },
            botonTexto: { type: String, trim: true, maxlength: 40 },
            productId: { type: Schema.Types.ObjectId, ref: 'Product' }
        }],
        validate: {
            validator: function (val: ISectionBlock[]) {
                return val.length <= MAX_BLOQUES_SECCION;
            },
            message: `La sección excede el límite de ${MAX_BLOQUES_SECCION} bloques de contenido.`
        }
    }
}, { timestamps: true });

SectionSchema.index({ isActive: 1, order: 1 });

export const Section = model<ISection>('Section', SectionSchema);