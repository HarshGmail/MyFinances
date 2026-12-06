import { describe, expect, it, vi } from 'vitest';
import {
  buildPriceAvailability,
  DataFeed,
  describePriceGaps,
  isFeedSettled,
  isFeedUnavailable,
} from '../dataFeeds';
import { latestGoldRate } from '../../calc/goldCategories';

function feed(overrides: Partial<DataFeed['query']>, needed?: boolean): DataFeed {
  return {
    label: 'Feed',
    needed,
    query: {
      data: undefined,
      isError: false,
      fetchStatus: 'fetching',
      refetch: vi.fn(),
      ...overrides,
    } as DataFeed['query'],
  };
}

describe('data feeds', () => {
  it('waits only for needed feeds that are still fetching without data', () => {
    expect(isFeedSettled(feed({}))).toBe(false);
    expect(isFeedSettled(feed({}, false))).toBe(true);
    expect(isFeedSettled(feed({ data: [] }))).toBe(true);
  });

  it('treats an errored or offline-paused feed as settled but unavailable', () => {
    const errored = feed({ isError: true, fetchStatus: 'idle' });
    const paused = feed({ fetchStatus: 'paused' });
    expect(isFeedSettled(errored)).toBe(true);
    expect(isFeedSettled(paused)).toBe(true);
    expect(isFeedUnavailable(errored)).toBe(true);
    expect(isFeedUnavailable(paused)).toBe(true);
  });

  it('keeps showing stale data from a feed whose refetch failed', () => {
    expect(isFeedUnavailable(feed({ data: { ok: true }, isError: true }))).toBe(false);
  });

  it('retries unavailable feeds and the extra price queries once each', () => {
    const failed = feed({ isError: true, fetchStatus: 'idle' });
    const healthy = feed({ data: [] });
    const availability = buildPriceAvailability(
      [{ ...failed, label: 'Crypto prices' }, healthy],
      ['ETH'],
      [failed.query]
    );
    expect(availability.hasGaps).toBe(true);
    expect(describePriceGaps(availability)).toBe(
      'Unavailable right now: Crypto prices, ETH. Totals leave them out.'
    );
    availability.retry();
    expect(failed.query.refetch).toHaveBeenCalledTimes(1);
    expect(healthy.query.refetch).not.toHaveBeenCalled();
  });

  it('reports no gaps when everything loaded', () => {
    expect(buildPriceAvailability([feed({ data: [] })], []).hasGaps).toBe(false);
  });
});

describe('latestGoldRate', () => {
  it('uses the newest usable rate and skips blanks', () => {
    expect(
      latestGoldRate([
        { date: '2026-06-08', rate: '9000' },
        { date: '2026-06-09', rate: '9100' },
        { date: '2026-06-10', rate: '0' },
      ])
    ).toBe(9100);
    expect(latestGoldRate([])).toBeNull();
    expect(latestGoldRate(undefined)).toBeNull();
  });
});
