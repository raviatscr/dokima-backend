import { Router } from 'express';
import { asyncHandler } from '../../core/middleware/asyncHandler';
import { BusinessController } from '../controllers/BusinessController';

const router = Router();
const controller = new BusinessController();

// Listing must be registered before the param route so it isn't shadowed.
router.get('/', asyncHandler(controller.list));
router.get('/:idOrSlug', asyncHandler(controller.getOne));

export const businessRouter = router;
