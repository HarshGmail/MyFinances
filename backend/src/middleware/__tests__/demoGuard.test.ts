import { describe, expect, it, vi } from 'vitest';
import { Request, Response } from 'express';
import { blockDemoMutations, isDemoAllowedPath } from '../demoGuard';
import { generateToken } from '../../utils/jwtHelpers';

const DEMO_TOKEN = generateToken({
  name: 'Demo',
  email: 'testuser@gmail.com',
  id: 'demo-user',
  tokenVersion: 0,
});

const REAL_TOKEN = generateToken({
  name: 'Asha',
  email: 'asha@example.com',
  id: 'user-1',
  tokenVersion: 0,
});

function runGuard(method: string, path: string, token: string) {
  const req = { method, path, headers: {}, cookies: { token } } as unknown as Request;
  const json = vi.fn();
  const res = { status: vi.fn(() => ({ json })) } as unknown as Response;
  const next = vi.fn();
  blockDemoMutations(req, res, next);
  return { next, status: (res.status as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] };
}

describe('isDemoAllowedPath', () => {
  it('allows only the listed auth and read-only endpoints', () => {
    expect(isDemoAllowedPath('/api/auth/login')).toBe(true);
    expect(isDemoAllowedPath('/api/auth/mobile/refresh/')).toBe(true);
    expect(isDemoAllowedPath('/api/vault/unlock/confirm')).toBe(true);
    expect(isDemoAllowedPath('/api/auth/profile')).toBe(false);
    expect(isDemoAllowedPath('/api/auth/change-password')).toBe(false);
    expect(isDemoAllowedPath('/api/auth/ingest-token/regenerate')).toBe(false);
    expect(isDemoAllowedPath('/api/auth/ingest-sender-email')).toBe(false);
  });
});

describe('blockDemoMutations', () => {
  it('blocks a demo user from editing the profile', () => {
    const { next, status } = runGuard('PUT', '/api/auth/profile', DEMO_TOKEN);
    expect(status).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('lets a demo user log out', () => {
    expect(runGuard('POST', '/api/auth/logout', DEMO_TOKEN).next).toHaveBeenCalled();
  });

  it('lets a demo user read data with GET', () => {
    expect(runGuard('GET', '/api/auth/profile', DEMO_TOKEN).next).toHaveBeenCalled();
  });

  it('does not affect other users', () => {
    expect(runGuard('PUT', '/api/auth/profile', REAL_TOKEN).next).toHaveBeenCalled();
  });
});
