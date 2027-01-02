import { Router } from 'express';
import { authenticate } from '../middleware/authMiddleware.js';
import { getReport, exportReport } from '../controllers/reportController.js';

const router = Router();

router.use(authenticate);

router.get('/:category/export', exportReport);
router.get('/:category', getReport);

export default router;
