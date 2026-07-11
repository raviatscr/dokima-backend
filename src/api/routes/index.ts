import { Router } from 'express';
import { businessRouter } from './business.routes';
import { metaRouter } from './meta.routes';

const router = Router();

router.use('/businesses', businessRouter);
router.use('/', metaRouter); // /verticals, /sitemap/businesses

export const apiRouter = router;
