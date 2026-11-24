// File: backend/scripts/migrate-slider-banners.ts
// Migración única de banners al nuevo modelo simplificado.
//
//   npx ts-node scripts/migrate-slider-banners.ts --dry-run   # solo muestra lo que cambiaría
//   npx ts-node scripts/migrate-slider-banners.ts             # aplica los cambios
//
// Cambios:
// - Layouts "default" y "media-left" pasan a "background-media" (conserva el texto).
// - Tema "custom" pasa a "dark".
// - Si un banner tiene imagen Y video, se conserva la imagen (los layouts antiguos la usaban).
// - Se eliminan precio, countdown, términos y descripción.
// Es idempotente: volver a ejecutarlo no cambia nada.

import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const DRY_RUN = process.argv.includes('--dry-run');

async function run(): Promise<void> {
    const uri = process.env.DATABASE_URL;
    if (!uri) throw new Error('Falta DATABASE_URL en el entorno');

    await mongoose.connect(uri);
    const col = mongoose.connection.collection('sliderbanners');

    const layoutFixes = await col.countDocuments({ 'design.layout': { $in: ['default', 'media-left'] } });
    const themeFixes = await col.countDocuments({ 'design.theme': 'custom' });
    const bothMedia = await col.countDocuments({
        'media.imageUrl': { $nin: [null, ''] },
        'media.videoUrl': { $nin: [null, ''] },
    });
    const legacyFields = await col.countDocuments({
        $or: [{ price: { $exists: true } }, { countdown: { $exists: true } }, { terms: { $exists: true } }, { description: { $exists: true } }],
    });

    console.log(`Banners con layout antiguo: ${layoutFixes}`);
    console.log(`Banners con tema "custom": ${themeFixes}`);
    console.log(`Banners con imagen y video a la vez: ${bothMedia}`);
    console.log(`Banners con campos eliminados (precio/countdown/terms/description): ${legacyFields}`);

    if (DRY_RUN) {
        console.log('Modo dry-run: no se modificó nada.');
        await mongoose.disconnect();
        return;
    }

    const layout = await col.updateMany(
        { 'design.layout': { $in: ['default', 'media-left'] } },
        { $set: { 'design.layout': 'background-media' } }
    );
    const theme = await col.updateMany({ 'design.theme': 'custom' }, { $set: { 'design.theme': 'dark' } });
    const media = await col.updateMany(
        { 'media.imageUrl': { $nin: [null, ''] }, 'media.videoUrl': { $nin: [null, ''] } },
        { $unset: { 'media.videoUrl': '' } }
    );
    const unset = await col.updateMany(
        {},
        { $unset: { price: '', countdown: '', terms: '', description: '' } }
    );

    console.log(`Layouts actualizados: ${layout.modifiedCount}`);
    console.log(`Temas actualizados: ${theme.modifiedCount}`);
    console.log(`Medios duplicados corregidos: ${media.modifiedCount}`);
    console.log(`Campos eliminados en: ${unset.modifiedCount} documento(s)`);

    await mongoose.disconnect();
}

run().catch(async (error) => {
    console.error('Error en la migración:', error);
    await mongoose.disconnect();
    process.exit(1);
});
