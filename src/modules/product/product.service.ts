import Product from "../../models/Product";
import { InventoryService } from '../inventory/inventory.service';
import { TipoMovimiento } from '../inventory/inventory.model';
import { FilterQuery } from "mongoose";

export class ProductService {
    /**
     * Listado administrativo con paginación y búsqueda
     */
    async getAllProducts(page: number, limit: number, search: string) {
        const skip = (page - 1) * limit;
        const filter: FilterQuery<any> = {};

        if (search) {
            // Buscamos solo en campos de texto para evitar CastError con los ObjectIds
            filter.$or = [
                { nombre: { $regex: search, $options: 'i' } },
                { sku: { $regex: search, $options: 'i' } },
                { barcode: { $regex: search, $options: 'i' } },
                { slug: { $regex: search, $options: 'i' } },
                { 'variants.sku': { $regex: search, $options: 'i' } },
                { 'variants.barcode': { $regex: search, $options: 'i' } }
            ];
        }

        const [products, total] = await Promise.all([
            Product.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate('categoria', 'nombre')
                .populate('brand', 'nombre')
                .lean(),
            Product.countDocuments(filter)
        ]);

        return {
            products,
            total,
            totalPages: Math.ceil(total / limit),
            currentPage: page
        };
    }

    /**
     * Catálogo rápido para el POS (Solo activos)
     */
    async getProductsForPos(query: string = '') {
        const filter: FilterQuery<any> = { isActive: true };

        if (query) {
            filter.$or = [
                { nombre: { $regex: query, $options: 'i' } },
                { barcode: query },
                { sku: query },
                { 'variants.barcode': query },
                { 'variants.sku': query }
            ];
        }

        return await Product.find(filter)
            .populate('categoria', 'nombre')
            .populate('brand', 'nombre')
            .limit(25)
            .lean();
    }

    /**
     * Búsqueda por escáner (Exacta)
     */
    async getProductByBarcode(barcode: string) {
        return await Product.findOne({
            $or: [{ barcode }, { 'variants.barcode': barcode }],
            isActive: true
        })
        .populate('categoria', 'nombre')
        .populate('brand', 'nombre');
    }

    /**
     * Guardar o actualizar producto
     */
    async saveProduct(id: string | undefined, data: any) {
        if (id) {
            const antes = await Product.findById(id).select('stock variants._id variants.stock').lean();
            const actualizado = await Product.findByIdAndUpdate(id, data, { new: true, runValidators: true });
            if (antes && actualizado) {
                await InventoryService.registrarDiferencias(
                    actualizado._id as any,
                    InventoryService.snapshotStock(antes as any),
                    InventoryService.snapshotStock(actualizado),
                    TipoMovimiento.EDICION_PRODUCTO
                );
            }
            return actualizado;
        }
        // Nota: El modelo requiere 'slug'. Si no viene en data, asegúrate de generarlo.
        const creado = await Product.create(data);
        await InventoryService.registrarDiferencias(
            creado._id as any,
            new Map(),
            InventoryService.snapshotStock(creado),
            TipoMovimiento.STOCK_INICIAL
        );
        return creado;
    }

    /**
     * Ajuste rápido de inventario
     */
    async updateStock(id: string, newStock: number) {
        // Pasa por el módulo de inventario: ajuste atómico y registro en el kardex.
        // En productos con variantes se debe ajustar cada variante desde /api/inventario/ajustes.
        await InventoryService.ajustarStockManual(id, newStock);
        return await Product.findById(id);
    }

    /**
     * Cambio de visibilidad
     */
    async toggleStatus(id: string, isActive: boolean) {
        return await Product.findByIdAndUpdate(
            id, 
            { $set: { isActive } }, 
            { new: true }
        );
    }

    /**
     * Eliminación física
     */
    async deleteProduct(id: string) {
        return await Product.findByIdAndDelete(id);
    }

    async getProductsByIds(ids: string[]) {


        const products = await Product.find({ _id: { $in: ids } })
            .populate('categoria', 'nombre')
            .populate('brand', 'nombre')
            .lean();
        
        return products;
    }

    async searchProducts(query: string) {
        const filter: FilterQuery<any> = {};

        if (query) {
            filter.$or = [
                { nombre: { $regex: query, $options: 'i' } },
                { sku: { $regex: query, $options: 'i' } },
                { barcode: { $regex: query, $options: 'i' } },
                { slug: { $regex: query, $options: 'i' } },
                { 'variants.sku': { $regex: query, $options: 'i' } },
                { 'variants.barcode': { $regex: query, $options: 'i' } }
            ];
        }

        console.log("Filtro de búsqueda:", filter);

        return await Product.find(filter)
            .populate('categoria', 'nombre')
            .populate('brand', 'nombre')
            .lean();

    }
}