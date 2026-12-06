import { describe, expect, it } from 'vitest';
import { computeUnrealizedGains, UnrealizedLot } from '../unrealizedGains';

const lot = (
  key: string,
  units: number,
  costPerUnit: number,
  holdingDays: number
): UnrealizedLot => ({
  key,
  units,
  costPerUnit,
  holdingDays,
});

describe('computeUnrealizedGains', () => {
  it('splits equity lots at 365 days and taxes 20% STCG / 12.5% LTCG', () => {
    const result = computeUnrealizedGains(
      [lot('A', 10, 100, 365), lot('A', 5, 80, 366), lot('B', 2, 50, 10)],
      new Map([
        ['A', 120],
        ['B', 40],
      ]),
      'stocks'
    );
    expect(result.byKey.A).toEqual({ stcg: 200, ltcg: 200, flat30: 0 });
    expect(result.byKey.B).toEqual({ stcg: -20, ltcg: 0, flat30: 0 });
    expect(result.totals.stcg).toBe(180);
    expect(result.totals.ltcg).toBe(200);
    expect(result.totals.stcgTax).toBeCloseTo(36);
    expect(result.totals.ltcgTax).toBeCloseTo(25);
    expect(result.totals.flatTax).toBe(0);
  });

  it('never taxes a net loss', () => {
    const result = computeUnrealizedGains(
      [lot('A', 1, 100, 10)],
      new Map([['A', 50]]),
      'mutualFunds'
    );
    expect(result.totals.stcg).toBe(-50);
    expect(result.totals.stcgTax).toBe(0);
  });

  it('uses a 730 day threshold for gold and leaves STCG tax to the slab', () => {
    const result = computeUnrealizedGains(
      [lot('gold', 1, 5000, 730), lot('gold', 1, 5000, 731)],
      new Map([['gold', 6000]]),
      'gold'
    );
    expect(result.totals).toMatchObject({ stcg: 1000, ltcg: 1000, stcgTax: 0, ltcgTax: 125 });
  });

  it('treats every crypto lot as a 30% flat gain regardless of holding period', () => {
    const result = computeUnrealizedGains(
      [lot('BTC', 1, 100, 10), lot('BTC', 1, 100, 1000)],
      new Map([['BTC', 150]]),
      'crypto'
    );
    expect(result.byKey.BTC).toEqual({ stcg: 0, ltcg: 0, flat30: 100 });
    expect(result.totals.flatTax).toBeCloseTo(30);
  });

  it('skips lots without a current price or with non-numeric amounts', () => {
    const result = computeUnrealizedGains(
      [lot('A', 1, 100, 10), lot('B', Number.NaN, 100, 10)],
      new Map([['B', 150]]),
      'stocks'
    );
    expect(result.byKey).toEqual({});
    expect(result.totals.stcg).toBe(0);
  });
});
