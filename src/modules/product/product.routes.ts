import express, { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { exportarProductosCsv, importarProductosCsv } from './product.csv';
import { requirePermiso } from '../../middleware/permisos.middleware';
import { validateSchema } from '../../middleware/validate.middleware';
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

// ── Exportar / importar CSV ──────────────────────────────────────────────────
const importarProductosSchema = z.object({
  body: z.object({
    csv: z.string().min(1, { message: 'El archivo está vacío' }).max(2_000_000, { message: 'El archivo supera 2 MB' }),
    modo: z.enum(['previsualizar', 'aplicar']),
  }),
});

router.get(
  '/exportar',
  authenticate,
  requirePermiso('productos.exportar'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const csv = await exportarProductosCsv();
      const fecha = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Lima' });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="productos-${fecha}.csv"`);
      res.status(200).send(csv);
    } catch (error) {
      next(error);
    }
  }
);

// CSV de hasta 2 MB (el parser global omite esta ruta; ver server.ts)
router.post(
  '/importar',
  express.json({ limit: '2mb' }),
  authenticate,
  requirePermiso('productos.importar'),
  validateSchema(importarProductosSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = importarProductosSchema.shape.body.parse(req.body);
      const data = await importarProductosCsv(body);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
);

// Rutas Administrativas (Inventario)
router.get('/', getAllProducts);
// Escritura: solo administradores (antes estaban abiertas sin autenticación)
router.post('/', authenticate, isAdmin, saveProduct); // Crear
router.put('/:id', authenticate, isAdmin, saveProduct); // Editar
router.patch('/:id/stock', authenticate, isAdmin, updateStock);
router.patch('/:id/status', authenticate, isAdmin, toggleStatus);
router.delete('/:id', authenticate, isAdmin, deleteProduct);




export default router;