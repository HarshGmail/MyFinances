import { Router } from 'express';
import { ingestUpiTransaction } from '../controllers/ingestController';
import { ingestLimiter } from '../middleware/rateLimits';

const router = Router();

// No JWT — authenticated via per-user ingest token in request body
router.use(ingestLimiter);
router.post('/upi', ingestUpiTransaction);

export default router;
