import jwt from 'jsonwebtoken';
import { Response, Request } from 'express';
import config from '../config';
import { getCurrentTokenVersion } from './tokenVersion';

interface UserData {
  name: string;
  email: string;
  id: string;
  tokenVersion: number;
}

export type TokenKind = 'session' | 'mcp';

export interface AuthTokenPayload {
  userId: string;
  name?: string;
  email?: string;
  kind?: TokenKind;
  tokenVersion?: number;
  iat?: number;
  exp?: number;
}

const SESSION_DURATION_SECONDS = 30 * 24 * 60 * 60;
const SESSION_DURATION_MS = SESSION_DURATION_SECONDS * 1000;
const MCP_TOKEN_DURATION_SECONDS = 24 * 60 * 60;
const JWT_ALGORITHM = 'HS256';
const AUTH_TOKEN_KINDS: ReadonlySet<string> = new Set<TokenKind>(['session', 'mcp']);

function signAuthToken(userData: UserData, kind: TokenKind, expiresInSeconds: number): string {
  return jwt.sign(
    {
      name: userData.name,
      email: userData.email,
      userId: userData.id,
      kind,
      tokenVersion: userData.tokenVersion,
    },
    config.JWT_SECRET,
    { expiresIn: expiresInSeconds, algorithm: JWT_ALGORITHM }
  );
}

export function generateToken(userData: UserData): string {
  return signAuthToken(userData, 'session', SESSION_DURATION_SECONDS);
}

export function generateMcpToken(userData: UserData): string {
  return signAuthToken(userData, 'mcp', MCP_TOKEN_DURATION_SECONDS);
}

export function isSessionToken(payload: Pick<AuthTokenPayload, 'kind'>): boolean {
  return payload.kind === undefined || payload.kind === 'session';
}

export function tokenVersionOf(payload: Pick<AuthTokenPayload, 'tokenVersion'>): number {
  return typeof payload.tokenVersion === 'number' ? payload.tokenVersion : 0;
}

export function verifyAuthTokenSignature(token: string): AuthTokenPayload | null {
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: [JWT_ALGORITHM] });
    if (typeof payload !== 'object' || payload === null) return null;
    const candidate = payload as AuthTokenPayload;
    if (typeof candidate.userId !== 'string') return null;
    if (candidate.kind !== undefined && !AUTH_TOKEN_KINDS.has(candidate.kind)) return null;
    return candidate;
  } catch {
    return null;
  }
}

export async function verifyActiveAuthToken(token: string): Promise<AuthTokenPayload | null> {
  const payload = verifyAuthTokenSignature(token);
  if (!payload) return null;
  const currentVersion = await getCurrentTokenVersion(payload.userId);
  if (currentVersion === null || currentVersion !== tokenVersionOf(payload)) return null;
  return payload;
}

export function setAuthCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('token', token, {
    httpOnly: true,
    secure: isProd,
    maxAge: SESSION_DURATION_MS,
    sameSite: 'lax',
    domain: isProd ? '.my-finances.site' : undefined,
  });
}

export function clearAuthCookie(res: Response): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie('token', {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    domain: isProd ? '.my-finances.site' : undefined,
  });
}

export function refreshAuthCookieIfStale(res: Response, payload: AuthTokenPayload): void {
  const refreshed = reissueTokenIfStale(payload);
  if (refreshed) setAuthCookie(res, refreshed);
}

export function tokenExpiresAt(token: string): string | null {
  const decoded = jwt.decode(token) as { exp?: number } | null;
  return decoded?.exp ? new Date(decoded.exp * 1000).toISOString() : null;
}

export function reissueTokenIfStale(payload: AuthTokenPayload): string | null {
  if (!isSessionToken(payload)) return null;
  if (!payload.exp || !payload.name || !payload.email) return null;
  const secondsUntilExpiry = payload.exp - Math.floor(Date.now() / 1000);
  if (secondsUntilExpiry > SESSION_DURATION_SECONDS / 2) return null;
  return generateToken({
    name: payload.name,
    email: payload.email,
    id: payload.userId,
    tokenVersion: tokenVersionOf(payload),
  });
}

export function authenticateUser(res: Response, userData: UserData): string {
  const token = generateToken(userData);
  setAuthCookie(res, token);
  return token;
}

export function extractRequestToken(req: Request): { token?: string; fromCookie: boolean } {
  const authHeader = req.headers['authorization'];
  if (authHeader?.startsWith('Bearer ')) {
    return { token: authHeader.split(' ')[1], fromCookie: false };
  }
  const cookieToken = req.cookies?.token;
  return typeof cookieToken === 'string' && cookieToken
    ? { token: cookieToken, fromCookie: true }
    : { fromCookie: false };
}

export function getUserFromRequest(req: Request): AuthTokenPayload | null {
  const { token } = extractRequestToken(req);
  return token ? verifyAuthTokenSignature(token) : null;
}
