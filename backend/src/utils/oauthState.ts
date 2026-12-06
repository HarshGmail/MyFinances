import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import config from '../config';

const GMAIL_OAUTH_STATE_PURPOSE = 'gmail-oauth-state';
const OAUTH_STATE_TTL_SECONDS = 10 * 60;
const OAUTH_STATE_NONCE_BYTES = 16;
const OAUTH_STATE_ALGORITHM = 'HS256';

interface GmailOAuthStateClaims {
  purpose: string;
  userId: string;
  nonce: string;
}

function gmailOAuthStateSigningKey(): Buffer {
  return crypto.createHmac('sha256', config.JWT_SECRET).update(GMAIL_OAUTH_STATE_PURPOSE).digest();
}

export function createGmailOAuthState(userId: string): string {
  const claims: GmailOAuthStateClaims = {
    purpose: GMAIL_OAUTH_STATE_PURPOSE,
    userId,
    nonce: crypto.randomBytes(OAUTH_STATE_NONCE_BYTES).toString('hex'),
  };
  return jwt.sign(claims, gmailOAuthStateSigningKey(), {
    expiresIn: OAUTH_STATE_TTL_SECONDS,
    algorithm: OAUTH_STATE_ALGORITHM,
  });
}

export function readGmailOAuthStateUserId(state: string): string | null {
  try {
    const claims = jwt.verify(state, gmailOAuthStateSigningKey(), {
      algorithms: [OAUTH_STATE_ALGORITHM],
    }) as Partial<GmailOAuthStateClaims>;
    if (claims.purpose !== GMAIL_OAUTH_STATE_PURPOSE) return null;
    if (typeof claims.userId !== 'string' || typeof claims.nonce !== 'string') return null;
    return claims.userId;
  } catch {
    return null;
  }
}
