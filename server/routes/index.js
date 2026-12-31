import { Router } from 'express';
import healthRoutes from './healthRoutes.js';
import authRoutes from './authRoutes.js';
import supplierRoutes from './supplierRoutes.js';
import materialRoutes from './materialRoutes.js';
import purchaseOrderRoutes from './purchaseOrderRoutes.js';
import dispatchRoutes from './dispatchRoutes.js';
import gateArrivalRoutes from './gateArrivalRoutes.js';
import goodsReceiptRoutes from './goodsReceiptRoutes.js';
import qualityInspectionRoutes from './qualityInspectionRoutes.js';
import discrepancyRoutes from './discrepancyRoutes.js';
import inventoryRoutes from './inventoryRoutes.js';
import productionRequirementRoutes from './productionRequirementRoutes.js';
import productionReadinessRoutes from './productionReadinessRoutes.js';
import materialShortageRoutes from './materialShortageRoutes.js';
import dashboardRoutes from './dashboardRoutes.js';
import analyticsRoutes from './analyticsRoutes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/suppliers', supplierRoutes);
router.use('/materials', materialRoutes);
router.use('/purchase-orders', purchaseOrderRoutes);
router.use('/dispatches', dispatchRoutes);
router.use('/gate-arrivals', gateArrivalRoutes);
router.use('/goods-receipts', goodsReceiptRoutes);
router.use('/quality-inspections', qualityInspectionRoutes);
router.use('/discrepancies', discrepancyRoutes);
router.use('/inventory', inventoryRoutes);
router.use('/production-requirements', productionRequirementRoutes);
router.use('/production-readiness', productionReadinessRoutes);
router.use('/shortages', materialShortageRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/analytics', analyticsRoutes);

export default router;
