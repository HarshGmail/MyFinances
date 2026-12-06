import { describe, expect, it } from 'vitest';
import { cagr, earliestDate, firstTransactionDate } from '../cagr';

describe('cagr', () => {
  it('annualises growth from the start date', () => {
    const rate = cagr({
      netInvested: 100000,
      currentValue: 121000,
      startDate: new Date('2024-01-01'),
      asOf: new Date('2026-01-01'),
    });
    expect(rate).toBeCloseTo(0.1, 2);
  });

  it('returns null inside the first two weeks', () => {
    expect(
      cagr({
        netInvested: 100,
        currentValue: 110,
        startDate: new Date('2026-01-01'),
        asOf: new Date('2026-01-10'),
      })
    ).toBeNull();
  });

  it('returns null for non-positive or non-finite amounts', () => {
    const startDate = new Date('2020-01-01');
    expect(cagr({ netInvested: 0, currentValue: 100, startDate })).toBeNull();
    expect(cagr({ netInvested: -5, currentValue: 100, startDate })).toBeNull();
    expect(cagr({ netInvested: 100, currentValue: 0, startDate })).toBeNull();
    expect(cagr({ netInvested: NaN, currentValue: 100, startDate })).toBeNull();
  });

  it('reports a loss as a negative rate', () => {
    const rate = cagr({
      netInvested: 100,
      currentValue: 81,
      startDate: new Date('2024-01-01'),
      asOf: new Date('2026-01-01'),
    });
    expect(rate).toBeCloseTo(-0.1, 2);
  });
});

describe('date helpers', () => {
  it('finds the first transaction date and skips unparseable ones', () => {
    expect(
      firstTransactionDate([
        { date: '2024-05-01' },
        { date: 'not a date' },
        { date: new Date('2023-02-01') },
      ])
    ).toEqual(new Date('2023-02-01'));
    expect(firstTransactionDate([])).toBeNull();
    expect(firstTransactionDate(null)).toBeNull();
  });

  it('picks the earliest of optional dates', () => {
    expect(earliestDate([null, new Date('2025-01-01'), undefined, new Date('2024-06-01')])).toEqual(
      new Date('2024-06-01')
    );
    expect(earliestDate([null, undefined])).toBeNull();
  });
});
