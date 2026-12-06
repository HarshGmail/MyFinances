import { Request, Response, NextFunction } from 'express';
import { extractRequestToken, verifyAuthTokenSignature } from '../utils/jwtHelpers';

const DEMO_EMAIL = 'testuser@gmail.com';
const MUTATION_METHODS = new Set(['POST', 'PUT', 'DELETE', 'PATCH']);

const DEMO_ALLOWED_AUTH_PATHS = [
  '/api/auth/login',
  '/api/auth/signup',
  '/api/auth/demo-login',
  '/api/auth/logout',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/auth/mobile/login',
  '/api/auth/mobile/signup',
  '/api/auth/mobile/demo-login',
  '/api/auth/mobile/refresh',
];

const DEMO_ALLOWED_READ_ONLY_POSTS = [
  '/api/crypto/getCoinPrices',
  '/api/funds/nav-history',
  '/api/vault/unlock',
  '/api/vault/unlock/confirm',
];

const TRAILING_SLASHES = /\/+$/;

function normalizePath(path: string): string {
  return path.replace(TRAILING_SLASHES, '').toLowerCase();
}

const DEMO_ALLOWED_PATHS = new Set(
  [...DEMO_ALLOWED_AUTH_PATHS, ...DEMO_ALLOWED_READ_ONLY_POSTS].map(normalizePath)
);

export function isDemoAllowedPath(path: string): boolean {
  return DEMO_ALLOWED_PATHS.has(normalizePath(path));
}

export function blockDemoMutations(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATION_METHODS.has(req.method) || isDemoAllowedPath(req.path)) {
    next();
    return;
  }

  const { token } = extractRequestToken(req);
  const payload = token ? verifyAuthTokenSignature(token) : null;
  if (payload?.email === DEMO_EMAIL) {
    res.status(403).json({ success: false, message: 'Demo data is read-only' });
    return;
  }

  next();
}
