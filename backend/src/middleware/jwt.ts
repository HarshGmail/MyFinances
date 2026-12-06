import { Request, Response, NextFunction } from 'express';
import {
  extractRequestToken,
  refreshAuthCookieIfStale,
  verifyActiveAuthToken,
} from '../utils/jwtHelpers';

export interface AuthRequest extends Request {
  user?: { name: string; email: string; userId: string };
}

export async function authenticateToken(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const { token, fromCookie } = extractRequestToken(req);

  if (!token) {
    res.status(401).json({ success: false, message: 'No token provided' });
    return;
  }

  let payload;
  try {
    payload = await verifyActiveAuthToken(token);
  } catch (err) {
    next(err);
    return;
  }

  if (!payload) {
    res.status(401).json({ success: false, message: 'Invalid or expired token' });
    return;
  }

  req.user = payload as { name: string; email: string; userId: string };
  if (fromCookie) refreshAuthCookieIfStale(res, payload);
  next();
}
