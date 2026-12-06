import { afterEach, describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import { createGmailOAuthState, readGmailOAuthStateUserId } from '../oauthState';

const USER_ID = '64b7f0c2a1b2c3d4e5f60718';
const ELEVEN_MINUTES_MS = 11 * 60 * 1000;

afterEach(() => {
  vi.useRealTimers();
});

describe('Gmail OAuth state', () => {
  it('round-trips the user id', () => {
    expect(readGmailOAuthStateUserId(createGmailOAuthState(USER_ID))).toBe(USER_ID);
  });

  it('uses a fresh nonce every time', () => {
    expect(createGmailOAuthState(USER_ID)).not.toBe(createGmailOAuthState(USER_ID));
  });

  it('rejects a raw user id, the old state format', () => {
    expect(readGmailOAuthStateUserId(USER_ID)).toBeNull();
  });

  it('rejects a state whose payload was edited', () => {
    const [header, , signature] = createGmailOAuthState(USER_ID).split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ purpose: 'gmail-oauth-state', userId: 'attacker', nonce: 'n' })
    ).toString('base64url');
    expect(readGmailOAuthStateUserId(`${header}.${forgedPayload}.${signature}`)).toBeNull();
  });

  it('rejects a session token signed with the JWT secret', () => {
    const sessionToken = jwt.sign(
      { userId: USER_ID, purpose: 'gmail-oauth-state', nonce: 'n' },
      'vitest-jwt-secret'
    );
    expect(readGmailOAuthStateUserId(sessionToken)).toBeNull();
  });

  it('expires after ten minutes', () => {
    vi.useFakeTimers();
    const state = createGmailOAuthState(USER_ID);
    vi.advanceTimersByTime(ELEVEN_MINUTES_MS);
    expect(readGmailOAuthStateUserId(state)).toBeNull();
  });
});
