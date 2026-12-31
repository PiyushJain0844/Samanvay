import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import authRoutes from './authRoutes.js';
import supplierRoutes from './supplierRoutes.js';
import materialRoutes from './materialRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/materials', materialRoutes);

export default router;
