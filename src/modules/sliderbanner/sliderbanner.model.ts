// File: backend/src/modules/sliderbanner/sliderbanner.model.ts
// Banner del carrusel principal. Contenido simplificado: título, subtítulo, destino y
// UN solo medio (imagen o video) gestionado por el módulo de medios.

import mongoose, { Schema, Document } from 'mongoose';

export const SLIDER_LAYOUTS = ['image-only', 'background-media'] as const;
export type SliderLayout = (typeof SLIDER_LAYOUTS)[number];

export const SLIDER_THEMES = ['dark', 'light'] as const;
export type SliderTheme = (typeof SLIDER_THEMES)[number];

export interface ISliderMedia {
    /** Exactamente uno de imageUrl / videoUrl debe estar definido. */
    imageUrl?: string;
    videoUrl?: string;
}

export interface ISliderDesign {
    layout: SliderLayout;
    theme: SliderTheme;
}

export interface ISliderSchedule {
    startsAt?: Date;
    endsAt?: Date;
}

export interface ISliderBanner extends Document {
    title: string;
    subtitle?: string;
    destUrl?: string;
    openInNewTab: boolean;
    media: ISliderMedia;
    design: ISliderDesign;
    schedule?: ISliderSchedule;
    isActive: boolean;
    order: number;
    createdAt: Date;
    updatedAt: Date;
}

const sliderMediaSchema = new Schema<ISliderMedia>(
    {
        imageUrl: { type: String, trim: true },
        videoUrl: { type: String, trim: true },
    },
    { _id: false }
);

const sliderDesignSchema = new Schema<ISliderDesign>(
    {
        layout: { type: String, enum: SLIDER_LAYOUTS, default: 'image-only', required: true },
        theme: { type: String, enum: SLIDER_THEMES, default: 'dark' },
    },
    { _id: false }
);

const sliderScheduleSchema = new Schema<ISliderSchedule>(
    {
        startsAt: { type: Date },
        endsAt: { type: Date },
    },
    { _id: false }
);

const sliderBannerSchema = new Schema<ISliderBanner>(
    {
        title: { type: String, required: true, trim: true, maxlength: 120 },
        subtitle: { type: String, trim: true, maxlength: 200 },
        destUrl: { type: String, trim: true },
        openInNewTab: { type: Boolean, default: false },
        media: { type: sliderMediaSchema, default: () => ({}) },
        design: { type: sliderDesignSchema, default: () => ({ layout: 'image-only', theme: 'dark' }) },
        schedule: { type: sliderScheduleSchema },
        isActive: { type: Boolean, default: true },
        order: { type: Number, default: 0 },
    },
    { timestamps: true }
);

sliderBannerSchema.index({ isActive: 1, order: 1 });
sliderBannerSchema.index({ 'schedule.startsAt': 1, 'schedule.endsAt': 1 });

export default mongoose.model<ISliderBanner>('SliderBanner', sliderBannerSchema);
