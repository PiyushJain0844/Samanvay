import { Router } from 'express';
import { authenticate } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { globalSearchQuerySchema } from '../validators/searchValidator.js';
import { globalSearch } from '../controllers/searchController.js';

const router = Router();

router.use(authenticate);
router.get('/', validateRequest({ query: globalSearchQuerySchema }), globalSearch);

export default router;
