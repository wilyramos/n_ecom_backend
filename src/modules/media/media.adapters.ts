// File: backend/src/modules/media/media.adapters.ts
// Único punto donde el módulo de medios conoce a los consumidores.
// Para que una nueva entidad use medios, añade una entrada aquí: el resto del
// módulo no cambia.

import { Model } from 'mongoose';
import { MediaReference, MediaUsageProvider, registerMediaUsageProvider } from './media.usage';
import Product from '../../models/Product';
import Category from '../../models/Category';
import Brand from '../../models/Brand';
import ProductLine from '../../models/ProductLine';
import Collection from '../collection/collection.model';
import SliderBanner from '../sliderbanner/sliderbanner.model';
import { Advertisement } from '../advertisement/advertisement.model';
import { Section } from '../section/section.model';

interface UsageSource {
    module: string;
    model: Model<any>;
    /** Campo que muestra la etiqueta (nombre, título...). */
    labelField: string;
    /** Rutas (pueden ser anidadas) donde se guardan URLs de medios. */
    fields: string[];
}

const createProvider = ({ module, model, labelField, fields }: UsageSource): MediaUsageProvider => ({
    module,
    async find(urls: string[]): Promise<MediaReference[]> {
        const perField = await Promise.all(
            fields.map(async (field) => {
                const docs = await model
                    .find({ [field]: { $in: urls } })
                    .select(`${labelField} _id`)
                    .limit(50)
                    .lean();
                return docs.map((doc: any) => ({
                    module,
                    id: String(doc._id),
                    label: String(doc[labelField] ?? doc._id),
                    field,
                }));
            })
        );
        return perField.flat();
    },
});

const sources: UsageSource[] = [
    {
        module: 'product',
        model: Product,
        labelField: 'nombre',
        fields: ['imagenes', 'videos', 'variants.imagenes'],
    },
    { module: 'category', model: Category, labelField: 'nombre', fields: ['image'] },
    { module: 'brand', model: Brand, labelField: 'nombre', fields: ['logo'] },
    { module: 'product-line', model: ProductLine, labelField: 'nombre', fields: ['image'] },
    { module: 'collection', model: Collection, labelField: 'name', fields: ['image'] },
    { module: 'slider-banner', model: SliderBanner, labelField: 'title', fields: ['media.imageUrl', 'media.videoUrl'] },
    { module: 'advertisement', model: Advertisement, labelField: 'title', fields: ['imageUrl'] },
    { module: 'section', model: Section, labelField: 'title', fields: ['blocks.imageUrl'] },
];

sources.forEach((source) => registerMediaUsageProvider(createProvider(source)));
