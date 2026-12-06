import { beforeEach, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';

const { currentVersions } = vi.hoisted(() => ({ currentVersions: new Map<string, number>() }));

vi.mock('../tokenVersion', () => ({
  getCurrentTokenVersion: async (userId: string) => currentVersions.get(userId) ?? null,
}));

import {
  generateMcpToken,
  generateToken,
  isSessionToken,
  reissueTokenIfStale,
  verifyActiveAuthToken,
  verifyAuthTokenSignature,
} from '../jwtHelpers';
import { createGmailOAuthState } from '../oauthState';

const JWT_SECRET = 'vitest-jwt-secret';
const USER = { name: 'Asha', email: 'asha@example.com', id: 'user-1', tokenVersion: 2 };
const SECONDS_PER_DAY = 24 * 60 * 60;

function signLegacyToken(expiresInSeconds: number, extraClaims: Record<string, unknown> = {}) {
  return jwt.sign(
    { name: USER.name, email: USER.email, userId: USER.id, ...extraClaims },
    JWT_SECRET,
    { expiresIn: expiresInSeconds }
  );
}

beforeEach(() => {
  currentVersions.clear();
  currentVersions.set(USER.id, USER.tokenVersion);
});

describe('token kinds', () => {
  it('stamps session and mcp tokens with their kind and version', () => {
    expect(jwt.decode(generateToken(USER))).toMatchObject({ kind: 'session', tokenVersion: 2 });
    expect(jwt.decode(generateMcpToken(USER))).toMatchObject({ kind: 'mcp', tokenVersion: 2 });
  });

  it('treats tokens without a kind as sessions', () => {
    expect(isSessionToken({})).toBe(true);
    expect(isSessionToken({ kind: 'session' })).toBe(true);
    expect(isSessionToken({ kind: 'mcp' })).toBe(false);
  });
});

describe('reissueTokenIfStale', () => {
  it('never refreshes an mcp token', () => {
    const payload = verifyAuthTokenSignature(generateMcpToken(USER));
    expect(payload).not.toBeNull();
    expect(
      reissueTokenIfStale({ ...payload!, exp: Math.floor(Date.now() / 1000) + 60 })
    ).toBeNull();
  });

  it('leaves a fresh session alone', () => {
    const payload = verifyAuthTokenSignature(generateToken(USER));
    expect(reissueTokenIfStale(payload!)).toBeNull();
  });

  it('refreshes a stale legacy session as a versioned session token', () => {
    currentVersions.set(USER.id, 0);
    const payload = verifyAuthTokenSignature(signLegacyToken(SECONDS_PER_DAY));
    const refreshed = reissueTokenIfStale(payload!);
    expect(refreshed).not.toBeNull();
    expect(jwt.decode(refreshed!)).toMatchObject({ kind: 'session', tokenVersion: 0 });
  });
});

describe('verifyAuthTokenSignature', () => {
  it('rejects a Gmail OAuth state token', () => {
    expect(verifyAuthTokenSignature(createGmailOAuthState(USER.id))).toBeNull();
  });

  it('rejects unknown token kinds', () => {
    expect(verifyAuthTokenSignature(signLegacyToken(60, { kind: 'invite' }))).toBeNull();
  });

  it('rejects tokens signed with another secret', () => {
    const forged = jwt.sign({ userId: USER.id }, 'not-the-secret');
    expect(verifyAuthTokenSignature(forged)).toBeNull();
  });
});

describe('verifyActiveAuthToken', () => {
  it('accepts a token whose version matches the user', async () => {
    expect(await verifyActiveAuthToken(generateToken(USER))).toMatchObject({ userId: USER.id });
  });

  it('rejects a token issued before a password change', async () => {
    const token = generateToken(USER);
    currentVersions.set(USER.id, USER.tokenVersion + 1);
    expect(await verifyActiveAuthToken(token)).toBeNull();
  });

  it('treats a legacy token without a version as version 0', async () => {
    currentVersions.set(USER.id, 0);
    expect(await verifyActiveAuthToken(signLegacyToken(60))).not.toBeNull();
    currentVersions.set(USER.id, 1);
    expect(await verifyActiveAuthToken(signLegacyToken(60))).toBeNull();
  });

  it('rejects tokens for users that no longer exist', async () => {
    currentVersions.clear();
    expect(await verifyActiveAuthToken(generateToken(USER))).toBeNull();
  });
});
