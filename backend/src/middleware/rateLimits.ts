import { Request, Response } from 'express';
import { ipKeyGenerator, rateLimit, Options } from 'express-rate-limit';
import type { AuthRequest } from './jwt';

const MINUTE_MS = 60 * 1000;
const FIFTEEN_MINUTES_MS = 15 * MINUTE_MS;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const CLOUDFLARE_CLIENT_IP_HEADER = 'cf-connecting-ip';
const UNKNOWN_CLIENT = 'unknown-client';

export const RATE_LIMITED_MESSAGE = 'Too many requests, please try again later';

export function clientIpKey(req: Pick<Request, 'headers' | 'ip'>): string {
  const cloudflareIp = req.headers[CLOUDFLARE_CLIENT_IP_HEADER];
  const clientIp =
    typeof cloudflareIp === 'string' && cloudflareIp.trim() ? cloudflareIp.trim() : req.ip;
  return clientIp ? ipKeyGenerator(clientIp) : UNKNOWN_CLIENT;
}

export function submittedEmailKey(req: Pick<Request, 'body'>): string | null {
  const email = req.body?.email;
  return typeof email === 'string' && email.trim() ? `email:${email.trim().toLowerCase()}` : null;
}

function respondRateLimited(_req: Request, res: Response) {
  res.status(429).json({ success: false, message: RATE_LIMITED_MESSAGE });
}

type LimiterSettings = Pick<Options, 'windowMs' | 'limit'> & Partial<Options>;

function perIpLimiter(settings: LimiterSettings) {
  return rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: clientIpKey,
    handler: respondRateLimited,
    ...settings,
  });
}

function perSubmittedEmailLimiter(settings: LimiterSettings) {
  return rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => submittedEmailKey(req) ?? clientIpKey(req),
    skip: (req) => submittedEmailKey(req) === null,
    handler: respondRateLimited,
    ...settings,
  });
}

export const loginIpLimiter = perIpLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 10,
  skipSuccessfulRequests: true,
});

export const loginEmailLimiter = perSubmittedEmailLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 10,
  skipSuccessfulRequests: true,
});

export const signupLimiter = perIpLimiter({ windowMs: HOUR_MS, limit: 10 });

export const demoLoginLimiter = perIpLimiter({ windowMs: FIFTEEN_MINUTES_MS, limit: 30 });

export const forgotPasswordIpLimiter = perIpLimiter({ windowMs: HOUR_MS, limit: 10 });

export const forgotPasswordEmailLimiter = perSubmittedEmailLimiter({ windowMs: HOUR_MS, limit: 5 });

export const resetPasswordLimiter = perIpLimiter({ windowMs: FIFTEEN_MINUTES_MS, limit: 10 });

export const ingestTokenExchangeLimiter = perIpLimiter({
  windowMs: FIFTEEN_MINUTES_MS,
  limit: 20,
  skipSuccessfulRequests: true,
});

export const ingestLimiter = perIpLimiter({ windowMs: FIFTEEN_MINUTES_MS, limit: 100 });

function perUserLimiter(settings: LimiterSettings) {
  return rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => (req as AuthRequest).user?.userId ?? clientIpKey(req),
    handler: respondRateLimited,
    ...settings,
  });
}

export const stockIdeaRefreshLimiter = perUserLimiter({ windowMs: DAY_MS, limit: 3 });

export const stockIdeaSubmitLimiter = perUserLimiter({ windowMs: DAY_MS, limit: 100 });

export const webhookLimiter = perIpLimiter({ windowMs: FIFTEEN_MINUTES_MS, limit: 300 });
