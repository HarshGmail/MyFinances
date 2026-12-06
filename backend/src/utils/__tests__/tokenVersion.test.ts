import { describe, expect, it, vi } from 'vitest';
import { createTokenVersionCache, storedTokenVersion } from '../tokenVersion';

describe('createTokenVersionCache', () => {
  it('serves cached versions until the TTL passes', async () => {
    let currentTime = 1_000;
    const load = vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    const cache = createTokenVersionCache(load, 500, () => currentTime);

    expect(await cache.get('user-1')).toBe(0);
    currentTime += 499;
    expect(await cache.get('user-1')).toBe(0);
    expect(load).toHaveBeenCalledTimes(1);

    currentTime += 1;
    expect(await cache.get('user-1')).toBe(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('reloads immediately after invalidation', async () => {
    const load = vi.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(4);
    const cache = createTokenVersionCache(load, 60_000, () => 0);

    expect(await cache.get('user-1')).toBe(3);
    cache.invalidate('user-1');
    expect(await cache.get('user-1')).toBe(4);
  });

  it('caches a missing user as null', async () => {
    const load = vi.fn().mockResolvedValue(null);
    const cache = createTokenVersionCache(load, 60_000, () => 0);

    expect(await cache.get('ghost')).toBeNull();
    expect(await cache.get('ghost')).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe('storedTokenVersion', () => {
  it('treats a missing or malformed field as version 0', () => {
    expect(storedTokenVersion({})).toBe(0);
    expect(storedTokenVersion({ tokenVersion: 'x' })).toBe(0);
    expect(storedTokenVersion({ tokenVersion: 5 })).toBe(5);
  });
});
