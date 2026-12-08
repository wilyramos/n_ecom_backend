// File: backend/src/modules/section/section.service.ts

import { FilterQuery, UpdateQuery, Types } from 'mongoose';
import slugify from 'slugify';
import { Section, ISection, ISectionBlock, MAX_BLOQUES_SECCION } from './section.model';
import { AppError } from '../../utils/AppError';
import { buildPagination } from '../../utils/pagination';
import { IRespuestaSeccionesPaginadas, ISeccionesFiltrosAdmin } from './section.interfaces';

export class SectionService {
    /**
     * Obtiene todas las secciones activas ordenadas de manera ascendente.
     */
    async getActiveSections(): Promise<ISection[]> {
        return await Section.find({ isActive: true })
            .sort({ order: 1 })
            .populate({
                path: 'blocks.productId',
                select: 'nombre precio imagenes slug stock'
            })
            .lean();
    }

    /**
     * Obtiene el listado completo y paginado de secciones para el CMS administrativo.
     */
    async getAllSections(
        page: number = 1,
        limit: number = 10,
        filters: ISeccionesFiltrosAdmin = {}
    ): Promise<IRespuestaSeccionesPaginadas> {
        const skip = (page - 1) * limit;
        const query: FilterQuery<ISection> = {};
        if (filters.type) query.type = filters.type;
        if (typeof filters.isActive === 'boolean') query.isActive = filters.isActive;

        const [data, total] = await Promise.all([
            Section.find(query)
                .sort({ order: 1 })
                .skip(skip)
                .limit(limit)
                .populate({
                    path: 'blocks.productId',
                    select: 'nombre precio imagenes slug stock'
                })
                .lean(),
            Section.countDocuments(query)
        ]);

        const pagination = buildPagination(total, page, limit);

        return {
            data: data as ISection[],
            pagination,
            // Formato anterior (compatibilidad)
            meta: { total, page, pages: pagination.totalPages, limit }
        };
    }

    /**
     * Recupera el detalle de una sección basándose en su ID binario único.
     */
    async getSectionById(id: string): Promise<ISection> {
        if (!Types.ObjectId.isValid(id)) {
            throw new AppError('El identificador de sección provisto es inválido.', 400);
        }

        const section = await Section.findById(id)
            .populate({
                path: 'blocks.productId',
                select: 'nombre precio imagenes slug stock'
            })
            .lean();

        if (!section) {
            throw new AppError('La sección estructural solicitada no existe.', 404);
        }

        return section as ISection;
    }

    /**
     * Recupera una sección activa filtrando por su identificador slug único.
     */
    async getSectionBySlug(slug: string): Promise<ISection> {
        const section = await Section.findOne({ slug, isActive: true })
            .populate({
                path: 'blocks.productId',
                select: 'nombre precio imagenes slug stock'
            })
            .then(res => res ? res.toObject() : null); // Lean alternativo compatible con hooks pre-save si fueran necesarios

        if (!section) {
            throw new AppError(`Sección bajo el identificador '${slug}' no encontrada o inactiva.`, 404);
        }

        return section as ISection;
    }

    /**
     * Registra una nueva sección en el sistema sanitizando las colisiones de ruteo.
     */
    async createSection(sectionData: Partial<ISection>): Promise<ISection> {
        if (!sectionData.title) {
            throw new AppError('El título es requerido para inicializar la sección.', 400);
        }

        sectionData.slug = await this.generateUniqueSlug(sectionData.title);

        // Ajustes vacíos = valor por defecto (no se guardan)
        if (sectionData.settings) {
            sectionData.settings = Object.fromEntries(
                Object.entries(sectionData.settings).filter(([, v]) => v !== '' && v !== null && v !== undefined)
            ) as ISection['settings'];
        }

        if (sectionData.type === 'rich_text') {
            sectionData.blocks = [];
        } else {
            if (sectionData.settings) {
                sectionData.settings = { ...sectionData.settings, bodyText: undefined };
            }
            this.sanitizeAndValidateBlocks(sectionData.type, sectionData.blocks);
        }

        const newSection = new Section(sectionData);
        return await newSection.save();
    }

    /**
     * Actualiza las propiedades o colecciones de bloques de una sección mediante operaciones atómicas.
     */
    async updateSection(id: string, updateData: UpdateQuery<ISection>): Promise<ISection> {
        if (!Types.ObjectId.isValid(id)) {
            throw new AppError('El identificador de sección provisto es inválido.', 400);
        }

        if (updateData.title) {
            const generatedSlug = slugify(updateData.title, { lower: true, strict: true, trim: true, locale: "es" });

            const colision = await Section.findOne({ slug: generatedSlug, _id: { $ne: id } });
            if (colision) {
                throw new AppError(`El título ingresado genera un slug '${generatedSlug}' ya utilizado en otra sección.`, 400);
            }
            updateData.slug = generatedSlug;
        }

        // Aseguramos la existencia de los operadores atómicos para evitar colisiones
        if (!updateData.$unset) updateData.$unset = {};

        if (updateData.type === 'rich_text') {
            // (Antes también se hacía $unset de "blocks" junto con blocks = [], y Mongo rechaza
            // modificar y borrar el mismo campo en una operación.)
            updateData.blocks = [];
        } else {
            this.sanitizeAndValidateBlocks(updateData.type, updateData.blocks);
        }

        // "settings" se aplana a notación de puntos: así se actualiza cada ajuste por separado
        // y un ajuste vacío ("" / null) se borra para volver al valor por defecto.
        if (updateData.settings) {
            const settings = updateData.settings as Record<string, unknown>;
            for (const [clave, valor] of Object.entries(settings)) {
                if (clave === 'bodyText' && updateData.type !== 'rich_text') continue;
                if (valor === undefined) continue;
                if (valor === '' || valor === null) {
                    updateData.$unset[`settings.${clave}`] = '';
                } else {
                    updateData[`settings.${clave}`] = valor;
                }
            }
            delete updateData.settings;
        }

        if (updateData.type !== 'rich_text') {
            updateData.$unset['settings.bodyText'] = '';
        }
        if (Object.keys(updateData.$unset).length === 0) delete updateData.$unset;

        const updatedSection = await Section.findByIdAndUpdate(
            id,
            updateData,
            { new: true, runValidators: true }
        ).populate({
            path: 'blocks.productId',
            select: 'nombre precio imagenes slug stock'
        });

        if (!updatedSection) {
            throw new AppError('No se encontró la sección para procesar los cambios.', 404);
        }

        return updatedSection;
    }

    private sanitizeAndValidateBlocks(type: string | undefined, blocks: ISectionBlock[] | undefined): void {
        if (!blocks || !Array.isArray(blocks)) return;

        if (blocks.length > MAX_BLOQUES_SECCION) {
            throw new AppError(`La sección no puede contener más de ${MAX_BLOQUES_SECCION} bloques de contenido.`, 400);
        }

        for (const [index, block] of blocks.entries()) {
            const rawProductId = block.productId as unknown as string | undefined;

            if (rawProductId === "" || (typeof rawProductId === "string" && rawProductId.trim() === "")) {
                delete block.productId;
            } else if (block.productId && !Types.ObjectId.isValid(block.productId.toString())) {
                console.log(`❌ Error: El bloque #${index + 1} posee un productId inválido:`, block.productId);
                throw new AppError(`El bloque #${index + 1} posee un identificador de producto inválido para la base de datos.`, 400);
            }

            if (type === 'product_grid' && !block.productId && !block.imageUrl) {
                throw new AppError(`El bloque #${index + 1} de la cuadrícula requiere un ID de producto o una imagen por lo menos.`, 400);
            }
            if ((type === 'featured_collections' || type === 'image_gallery') && !block.imageUrl) {
                throw new AppError(`El bloque #${index + 1} de la grilla de imágenes requiere subir una miniatura válida.`, 400);
            }
        }
    }

    /**
     * Remueve de forma definitiva un registro de sección de la base de datos.
     */
    async deleteSection(id: string): Promise<ISection> {
        if (!Types.ObjectId.isValid(id)) {
            throw new AppError('El identificador de sección provisto es inválido.', 400);
        }

        const deletedSection = await Section.findByIdAndDelete(id);

        if (!deletedSection) {
            throw new AppError('No se localizó la sección requerida para eliminación.', 404);
        }

        return deletedSection;
    }

    /**
     * Actualiza los índices de ordenamiento posicional en lote de múltiples secciones (Drag & Drop).
     */
    async reorderSections(orders: { id: string; order: number }[]): Promise<void> {
        if (!Array.isArray(orders) || orders.length === 0) {
            throw new AppError('El cuerpo de la petición debe contener un lote de órdenes estructural válido.', 400);
        }

        const bulkOps = orders.map((item) => {
            if (!Types.ObjectId.isValid(item.id)) {
                throw new AppError(`El ID '${item.id}' enviado en el lote de ordenamiento no es válido.`, 400);
            }
            return {
                updateOne: {
                    filter: { _id: item.id },
                    update: { $set: { order: item.order } },
                },
            };
        });

        await Section.bulkWrite(bulkOps);
    }

    /**
     * Algoritmo para garantizar slugs 100% únicos sin colisiones recursivas.
     */
    private async generateUniqueSlug(title: string): Promise<string> {
        const baseSlug = slugify(title, { lower: true, strict: true, trim: true, locale: "es" });

        let slug = baseSlug;
        let suffix = 1;
        let isUnique = false;

        while (!isUnique) {
            const existing = await Section.findOne({ slug });
            if (!existing) {
                isUnique = true;
            } else {
                slug = `${baseSlug}-${suffix}`;
                suffix++;
            }
        }
        return slug;
    }
}