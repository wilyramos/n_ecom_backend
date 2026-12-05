import { Router } from 'express';
import { 
    getPosProducts, 
    getByBarcode, 
    getAllProducts, 
    saveProduct, 
    updateStock, 
    deleteProduct,
    toggleStatus,
    getBatchByIds,
    searchProducts
} from './product.controller';
import { authenticate, isAdmin } from '../../middleware/auth.middleware';

const router = Router();

// Rutas para el POS
router.get('/pos', getPosProducts);
router.get('/barcode/:code', getByBarcode);
router.post('/batch', getBatchByIds);

// Rutas para el admin 

// buscar productos
router.get('/search', searchProducts);

// Rutas Administrativas (Inventario)
router.get('/', getAllProducts);
// Escritura: solo administradores (antes estaban abiertas sin autenticación)
router.post('/', authenticate, isAdmin, saveProduct); // Crear
router.put('/:id', authenticate, isAdmin, saveProduct); // Editar
router.patch('/:id/stock', authenticate, isAdmin, updateStock);
router.patch('/:id/status', authenticate, isAdmin, toggleStatus);
router.delete('/:id', authenticate, isAdmin, deleteProduct);




export default router;