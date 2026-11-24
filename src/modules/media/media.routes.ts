// File: backend/src/modules/media/media.routes.ts

import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware';
import { isAdmin, isAdminOrVendedor } from '../../middleware/auth.middleware';
import { uploadMediaFiles } from './media.upload';
import {
    deleteMedia,
    getMedia,
    getMediaUsage,
    listMedia,
    updateMedia,
    uploadMedia,
} from './media.controller';
// Registra los proveedores de uso (productos, marcas, etc.) antes de atender peticiones.
import './media.adapters';

const router = Router();

// Biblioteca: lectura para staff interno
router.get('/', authenticate, isAdminOrVendedor, listMedia);
router.get('/:id', authenticate, isAdminOrVendedor, getMedia);
router.get('/:id/usage', authenticate, isAdminOrVendedor, getMediaUsage);

// Escritura: solo administradores
router.post('/', authenticate, isAdmin, uploadMediaFiles, uploadMedia);
router.patch('/:id', authenticate, isAdmin, updateMedia);
router.delete('/:id', authenticate, isAdmin, deleteMedia);

export default router;
