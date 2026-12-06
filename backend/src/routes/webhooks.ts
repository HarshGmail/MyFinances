import express, { Router } from 'express';
import { handleResendEmailWebhook } from '../controllers/webhookController';
import { webhookLimiter } from '../middleware/rateLimits';
import { WEBHOOK_BODY_LIMIT } from '../middleware/bodyParsers';

const router = Router();

// No authentication — Resend verifies via signature header
router.post(
  '/email-received',
  webhookLimiter,
  express.raw({ type: () => true, limit: WEBHOOK_BODY_LIMIT }),
  handleResendEmailWebhook
);

export default router;
