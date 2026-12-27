import { describe, expect, it } from 'vitest';
import { buildUniverse, currentHoldings } from '../userPositions';
import { PositionTransaction } from '../ideaAccountability';
import { isNseSessionOpen, nextWeekdayRunAt, shiftIstDate } from '../nseClock';

describe('isNseSessionOpen', () => {
  it('is open from 09:15 up to but not including 15:30 IST on a weekday', () => {
    expect(isNseSessionOpen(new Date('2026-12-28T03:45:00Z'))).toBe(true);
    expect(isNseSessionOpen(new Date('2026-12-28T09:59:59Z'))).toBe(true);
  });

  it('is closed at 15:30 IST and before 09:15 IST', () => {
    expect(isNseSessionOpen(new Date('2026-12-28T10:00:00Z'))).toBe(false);
    expect(isNseSessionOpen(new Date('2026-12-28T03:44:59Z'))).toBe(false);
  });

  it('is closed on weekends', () => {
    expect(isNseSessionOpen(new Date('2026-12-26T05:00:00Z'))).toBe(false);
  });
});

describe('nextWeekdayRunAt', () => {
  it('runs on the same weekday after 16:15 IST when it is not yet past', () => {
    const next = nextWeekdayRunAt(new Date('2026-12-28T08:00:00Z'), 16, 15);
    expect(next.toISOString()).toBe('2026-12-28T10:45:00.000Z');
  });

  it('skips a Friday evening run to Monday at 16:15 IST', () => {
    const next = nextWeekdayRunAt(new Date('2026-12-25T11:30:00Z'), 16, 15);
    expect(next.toISOString()).toBe('2026-12-28T10:45:00.000Z');
  });

  it('skips a Sunday to Monday at 16:15 IST', () => {
    const next = nextWeekdayRunAt(new Date('2026-12-27T06:30:00Z'), 16, 15);
    expect(next.toISOString()).toBe('2026-12-28T10:45:00.000Z');
  });
});

describe('shiftIstDate', () => {
  it('adds calendar days', () => {
    expect(shiftIstDate('2026-12-28', { days: 56 })).toBe('2027-02-22');
  });

  it('adds months and clamps to the end of a shorter month', () => {
    expect(shiftIstDate('2026-01-31', { months: 1 })).toBe('2026-02-28');
  });

  it('rolls over the year when adding months', () => {
    expect(shiftIstDate('2026-11-15', { months: 24 })).toBe('2028-11-15');
  });
});

describe('buildUniverse', () => {
  it('lists holdings first, removes duplicates and caps the length', () => {
    expect(buildUniverse(['INFY', 'TCS'], ['TCS', 'RELIANCE', 'HDFCBANK'], 3)).toEqual([
      'INFY',
      'TCS',
      'RELIANCE',
    ]);
  });
});

describe('currentHoldings', () => {
  it('keeps only symbols with shares left after sales', () => {
    const transactions: PositionTransaction[] = [
      {
        id: '1',
        stockName: 'INFY',
        type: 'credit',
        date: new Date('2026-01-01'),
        numOfShares: 10,
        amount: 1000,
      },
      {
        id: '2',
        stockName: 'INFY',
        type: 'debit',
        date: new Date('2026-02-01'),
        numOfShares: 10,
        amount: 1200,
      },
      {
        id: '3',
        stockName: 'TCS',
        type: 'credit',
        date: new Date('2026-01-01'),
        numOfShares: 5,
        amount: 500,
      },
    ];
    const holdings = currentHoldings(transactions);
    expect([...holdings.keys()]).toEqual(['TCS']);
    expect(holdings.get('TCS')).toEqual({ shares: 5, averageCost: 100 });
  });
});
