import { Router } from 'express';
import { asyncHandler } from '../../core/middleware/asyncHandler';
import { MetaController } from '../controllers/MetaController';

const router = Router();
const controller = new MetaController();

router.get('/verticals', asyncHandler(controller.verticals));
router.get('/sitemap/businesses', asyncHandler(controller.sitemap));

export const metaRouter = router;
