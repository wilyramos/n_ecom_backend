// File: backend/src/modules/sliderbanner/sliderbanner.service.ts

import { FilterQuery, Types } from 'mongoose';
import SliderBanner, { ISliderBanner } from './sliderbanner.model';
import { AppError } from '../../utils/AppError';

// ─── TYPES ────────────────────────────────────────────────────────────────────

export interface GetAllAdminDto {
    page?: number;
    limit?: number;
    isActive?: boolean;
    search?: string;
}

export interface ReorderItemDto {
    id: string;
    order: number;
}

export interface PaginatedResult<T> {
    data: T[];
    meta: {
        total: number;
        page: number;
        limit: number;
        pages: number;
    };
}

// ─── SERVICE ──────────────────────────────────────────────────────────────────

export class SliderBannerService {
    private readonly model = SliderBanner;

    // ── HELPERS ───────────────────────────────────────────────────────────────

    private assertId(id: string): void {
        if (!Types.ObjectId.isValid(id)) {
            throw new AppError('ID inválido', 400);
        }
    }

    /** Quita espacios y convierte vacíos en undefined, para que "" no cuente como medio. */
    private normalizeMedia(media?: Partial<ISliderBanner['media']> | null): ISliderBanner['media'] | undefined {
        if (!media) return undefined;
        const result: ISliderBanner['media'] = {};
        const imageUrl = media.imageUrl?.trim();
        const videoUrl = media.videoUrl?.trim();
        if (imageUrl) result.imageUrl = imageUrl;
        if (videoUrl) result.videoUrl = videoUrl;
        return result;
    }

    /**
     * Reglas del banner. `data` es el estado final (en actualización, ya fusionado con el existente).
     * - Un banner muestra EXACTAMENTE un medio: imagen o video, nunca ambos ni ninguno.
     * - La programación debe tener fin posterior al inicio.
     */
    private validate(data: Partial<ISliderBanner>): void {
        const imageUrl = data.media?.imageUrl?.trim();
        const videoUrl = data.media?.videoUrl?.trim();

        if (imageUrl && videoUrl) {
            throw new AppError('Sube una imagen o un video, no ambos', 400);
        }
        if (!imageUrl && !videoUrl) {
            throw new AppError('El banner necesita una imagen o un video', 400);
        }

        if (data.schedule?.startsAt && data.schedule?.endsAt) {
            if (new Date(data.schedule.endsAt) <= new Date(data.schedule.startsAt)) {
                throw new AppError('La fecha de fin debe ser posterior a la de inicio', 400);
            }
        }
    }

    private sanitize(data: Record<string, any>): Record<string, any> {
        const clean: Record<string, any> = {};

        for (const key of Object.keys(data)) {
            const val = data[key];
            if (val === undefined) continue;

            if (
                val !== null &&
                typeof val === 'object' &&
                !Array.isArray(val) &&
                !(val instanceof Date)
            ) {
                clean[key] = this.sanitize(val);
            } else {
                clean[key] = val;
            }
        }

        return clean;
    }

    private scheduleFilter(): FilterQuery<ISliderBanner> {
        const now = new Date();
        return {
            $and: [
                {
                    $or: [
                        { 'schedule.startsAt': { $exists: false } },
                        { 'schedule.startsAt': null },
                        { 'schedule.startsAt': { $lte: now } },
                    ],
                },
                {
                    $or: [
                        { 'schedule.endsAt': { $exists: false } },
                        { 'schedule.endsAt': null },
                        { 'schedule.endsAt': { $gte: now } },
                    ],
                },
            ],
        };
    }

    // ── PUBLIC (STOREFRONT) ───────────────────────────────────────────────────

    async getActiveBanners(): Promise<ISliderBanner[]> {
        return this.model
            .find({ isActive: true, ...this.scheduleFilter() })
            .sort({ order: 1, createdAt: -1 })
            .limit(20)
            .lean()
            .exec() as unknown as ISliderBanner[];
    }

    // ── ADMIN ─────────────────────────────────────────────────────────────────

    async getAllForAdmin(dto: GetAllAdminDto = {}): Promise<PaginatedResult<ISliderBanner>> {
        const { page = 1, limit = 10, isActive, search } = dto;

        const filter: FilterQuery<ISliderBanner> = {};

        if (typeof isActive === 'boolean') filter.isActive = isActive;

        if (search?.trim()) {
            const regex = { $regex: search.trim(), $options: 'i' };
            filter.$or = [
                { title: regex },
                { subtitle: regex },
            ];
        }

        const [data, total] = await Promise.all([
            this.model
                .find(filter)
                .sort({ order: 1, createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean()
                .exec(),
            this.model.countDocuments(filter),
        ]);

        return {
            data: data as unknown as ISliderBanner[],
            meta: {
                total,
                page,
                limit,
                pages: Math.ceil(total / limit),
            },
        };
    }

    async getById(id: string): Promise<ISliderBanner> {
        this.assertId(id);

        const banner = await this.model.findById(id).lean().exec();
        if (!banner) throw new AppError('Banner no encontrado', 404);

        return banner as unknown as ISliderBanner;
    }

    async create(data: Partial<ISliderBanner>): Promise<ISliderBanner> {
        data.media = this.normalizeMedia(data.media);
        this.validate(data);

        if (data.order === undefined) {
            const last = await this.model
                .findOne()
                .sort({ order: -1 })
                .select('order')
                .lean();
            data.order = last ? (last.order ?? 0) + 1 : 1;
        }

        const created = await this.model.create(data);
        return this.getById(created._id.toString());
    }

    async update(id: string, data: Partial<ISliderBanner>): Promise<ISliderBanner> {
        this.assertId(id);

        const existing = await this.model.findById(id).lean();
        if (!existing) throw new AppError('Banner no encontrado', 404);

        const sanitized = this.sanitize(data as Record<string, any>);
        if (sanitized.media !== undefined) {
            sanitized.media = this.normalizeMedia(sanitized.media);
        }
        // Si la petición no trae `media`, se valida el medio que ya tiene el banner.
        this.validate({
            ...existing,
            ...sanitized,
            media: sanitized.media ?? (existing.media as ISliderBanner['media']),
        } as Partial<ISliderBanner>);

        const updated = await this.model
            .findByIdAndUpdate(id, { $set: sanitized }, { new: true, runValidators: true })
            .lean()
            .exec();

        if (!updated) throw new AppError('Banner no encontrado', 404);

        return updated as unknown as ISliderBanner;
    }

    async delete(id: string): Promise<void> {
        this.assertId(id);
        const deleted = await this.model.findByIdAndDelete(id);
        if (!deleted) throw new AppError('Banner no encontrado', 404);
    }

    async toggleActive(id: string): Promise<ISliderBanner> {
        this.assertId(id);

        const banner = await this.model.findById(id);
        if (!banner) throw new AppError('Banner no encontrado', 404);

        banner.isActive = !banner.isActive;
        await banner.save();

        return this.getById(id);
    }

    async reorderBanners(items: ReorderItemDto[]): Promise<void> {
        const ops = items
            .filter(({ id }) => Types.ObjectId.isValid(id))
            .map(({ id, order }) => ({
                updateOne: {
                    filter: { _id: new Types.ObjectId(id) },
                    update: { $set: { order } },
                },
            }));

        if (ops.length > 0) {
            await this.model.bulkWrite(ops);
        }
    }
}

export const sliderBannerService = new SliderBannerService();