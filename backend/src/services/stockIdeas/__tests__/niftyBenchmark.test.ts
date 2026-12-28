import { describe, expect, it, vi } from 'vitest';
import { ideaBenchmarkFields } from '../ideaBenchmark';
import { summariseOutcomes } from '../ideaEvaluation';
import {
  closeOnOrBefore,
  createNiftySeriesLoader,
  NiftySeries,
  niftyReturnPercent,
  resolveNullAfter,
} from '../niftyBenchmark';
import { DEFAULT_TRADING_COST_SETTINGS } from '../tradingCosts';

const DECIMAL_PLACES = 6;

const SERIES: NiftySeries = [
  { date: '2026-11-02', close: 20000 },
  { date: '2026-11-04', close: 20200 },
  { date: '2026-11-05', close: 20400 },
  { date: '2026-11-09', close: 21000 },
];

describe('niftyReturnPercent', () => {
  it('uses the last close on or before a date that falls on a holiday', () => {
    expect(closeOnOrBefore(SERIES, '2026-11-03')).toBe(20000);
    expect(closeOnOrBefore(SERIES, '2026-11-08')).toBe(20400);
    expect(niftyReturnPercent(SERIES, '2026-11-03', '2026-11-08')).toBeCloseTo(2, DECIMAL_PLACES);
  });

  it('is null when the series starts after the start date', () => {
    expect(niftyReturnPercent(SERIES, '2026-10-01', '2026-11-09')).toBeNull();
  });

  it('is null when there is no series', () => {
    expect(niftyReturnPercent(null, '2026-11-02', '2026-11-09')).toBeNull();
  });
});

describe('ideaBenchmarkFields', () => {
  const idea = {
    action: 'BUY' as const,
    status: 'target_hit' as const,
    priceAtIssue: 100,
    closePrice: 110,
    issuedOn: '2026-11-03',
    closedOn: '2026-11-08',
  };
  const context = {
    nifty: SERIES,
    settings: DEFAULT_TRADING_COST_SETTINGS,
    todayOn: '2026-11-10',
    currentPrice: null,
  };

  it('computes net return, Nifty return and alpha for a buy idea', () => {
    const fields = ideaBenchmarkFields(idea, context);
    expect(fields.netReturnPercent).toBeCloseTo(7.61994474, DECIMAL_PLACES);
    expect(fields.niftyReturnPercent).toBeCloseTo(2, DECIMAL_PLACES);
    expect(fields.alphaPercent).toBeCloseTo(5.61994474, DECIMAL_PLACES);
    expect(fields.grossAlphaPercent).toBeCloseTo(8, DECIMAL_PLACES);
  });

  it('compares an open buy idea up to today at the current price', () => {
    const fields = ideaBenchmarkFields(
      { ...idea, status: 'open', closePrice: null, closedOn: null },
      { ...context, currentPrice: 105 }
    );
    expect(fields.niftyReturnPercent).toBeCloseTo(5, DECIMAL_PLACES);
    expect(fields.netReturnPercent).not.toBeNull();
  });

  it('excludes sell ideas from the benchmark but still reports net return', () => {
    const fields = ideaBenchmarkFields({ ...idea, action: 'SELL', closePrice: 90 }, context);
    expect(fields.netReturnPercent).not.toBeNull();
    expect(fields.niftyReturnPercent).toBeNull();
    expect(fields.alphaPercent).toBeNull();
  });

  it('returns nothing for a hold idea', () => {
    expect(ideaBenchmarkFields({ ...idea, action: 'HOLD' }, context)).toEqual({
      netReturnPercent: null,
      niftyReturnPercent: null,
      alphaPercent: null,
      grossAlphaPercent: null,
    });
  });

  it('keeps net return but nulls the benchmark when the Nifty series is missing', () => {
    const fields = ideaBenchmarkFields(idea, { ...context, nifty: null });
    expect(fields.netReturnPercent).toBeCloseTo(7.61994474, DECIMAL_PLACES);
    expect(fields.niftyReturnPercent).toBeNull();
    expect(fields.alphaPercent).toBeNull();
  });
});

describe('summariseOutcomes benchmark counts', () => {
  const base = {
    action: 'BUY' as const,
    status: 'target_hit' as const,
    priceAtIssue: 100,
    closePrice: 110,
  };

  it('counts how many ideas beat Nifty out of those compared', () => {
    const stats = summariseOutcomes([
      { ...base, netReturnPercent: 7, niftyReturnPercent: 2, alphaPercent: 5 },
      { ...base, netReturnPercent: 1, niftyReturnPercent: 3, alphaPercent: -2 },
      { ...base, action: 'SELL', netReturnPercent: 4 },
    ]);
    expect(stats.benchmarkComparedCount).toBe(2);
    expect(stats.beatNiftyCount).toBe(1);
    expect(stats.averageNiftyReturnPercent).toBe(2.5);
    expect(stats.averageAlphaPercent).toBe(1.5);
    expect(stats.averageNetReturnPercent).toBe(4);
    expect(stats.averageComparedNetReturnPercent).toBe(4);
  });

  it('reports nulls and zero counts when no benchmark is available', () => {
    const stats = summariseOutcomes([{ ...base, netReturnPercent: 7 }]);
    expect(stats.benchmarkComparedCount).toBe(0);
    expect(stats.beatNiftyCount).toBe(0);
    expect(stats.averageNiftyReturnPercent).toBeNull();
    expect(stats.averageAlphaPercent).toBeNull();
    expect(stats.averageNetReturnPercent).toBe(7);
  });
});

describe('createNiftySeriesLoader', () => {
  const ONE_HOUR_MS = 60 * 60 * 1000;
  const TTL_MS = 3 * ONE_HOUR_MS;

  it('caches the series until the TTL passes and then refetches', async () => {
    let now = 0;
    const fetchCloses = vi.fn().mockResolvedValue([...SERIES].reverse());
    const load = createNiftySeriesLoader({ fetchCloses, now: () => now, ttlMs: TTL_MS });

    const first = await load();
    expect(first?.map((entry) => entry.date)).toEqual(SERIES.map((entry) => entry.date));
    now = ONE_HOUR_MS;
    await load();
    expect(fetchCloses).toHaveBeenCalledTimes(1);
    now = TTL_MS + 1;
    await load();
    expect(fetchCloses).toHaveBeenCalledTimes(2);
  });

  it('shares one in-flight request between concurrent callers', async () => {
    const fetchCloses = vi.fn().mockResolvedValue(SERIES);
    const load = createNiftySeriesLoader({ fetchCloses, now: () => 0, ttlMs: TTL_MS });
    await Promise.all([load(), load(), load()]);
    expect(fetchCloses).toHaveBeenCalledTimes(1);
  });

  it('returns null when the fetch fails and nothing is cached', async () => {
    const fetchCloses = vi.fn().mockResolvedValue(null);
    const load = createNiftySeriesLoader({ fetchCloses, now: () => 0, ttlMs: TTL_MS });
    expect(await load()).toBeNull();
  });

  it('serves the stale series when a refresh fails', async () => {
    let now = 0;
    const fetchCloses = vi.fn().mockResolvedValueOnce(SERIES).mockResolvedValueOnce(null);
    const load = createNiftySeriesLoader({ fetchCloses, now: () => now, ttlMs: TTL_MS });
    await load();
    now = TTL_MS + 1;
    expect(await load()).toEqual(SERIES);
  });
});

describe('resolveNullAfter', () => {
  it('passes through a result that arrives in time', async () => {
    await expect(resolveNullAfter(Promise.resolve([1]), 50)).resolves.toEqual([1]);
  });

  it('gives null when the work hangs past the timeout', async () => {
    vi.useFakeTimers();
    const hanging = new Promise<number[] | null>(() => undefined);
    const result = resolveNullAfter(hanging, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(result).resolves.toBeNull();
    vi.useRealTimers();
  });

  it('gives null when the work rejects', async () => {
    await expect(resolveNullAfter(Promise.reject(new Error('down')), 50)).resolves.toBeNull();
  });
});
