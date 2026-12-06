import { describe, expect, it } from 'vitest';
import { buildMfValueSeries } from '../mfValueSeries';
import { MutualFundInfo, MutualFundNavHistoryItem, MutualFundTransaction } from '../../types';

const funds = [
  { fundName: 'A', schemeNumber: 1 },
  { fundName: 'B', schemeNumber: 2 },
] as MutualFundInfo[];

function tx(
  fundName: string,
  type: 'credit' | 'debit',
  date: string,
  numOfUnits: number,
  amount: number
): MutualFundTransaction {
  return { fundName, type, date, numOfUnits, amount } as MutualFundTransaction;
}

function navs(entries: [string, number][]): MutualFundNavHistoryItem {
  return {
    data: entries.map(([date, nav]) => ({ date, nav: String(nav) })),
  } as MutualFundNavHistoryItem;
}

const at = (dayKey: string) => new Date(`${dayKey}T00:00:00`).getTime();
const valueOn = (points: [number, number][], dayKey: string) =>
  points.find(([timestamp]) => timestamp === at(dayKey))?.[1];

describe('buildMfValueSeries', () => {
  const today = new Date('2024-01-05T12:00:00');

  it('values units at the last known NAV, carrying it across gaps', () => {
    const result = buildMfValueSeries(
      [tx('A', 'credit', '2024-01-01', 10, 1000)],
      funds,
      {
        1: navs([
          ['01-01-2024', 100],
          ['03-01-2024', 110],
        ]),
      },
      today
    );
    const { valuation, invested } = result.byFund.A;
    expect(valuation).toHaveLength(5);
    expect(valueOn(valuation, '2024-01-02')).toBe(1000);
    expect(valueOn(valuation, '2024-01-05')).toBe(1100);
    expect(invested.every(([, value]) => value === 1000)).toBe(true);
  });

  it('reduces units and cost basis on a sell instead of adding to them', () => {
    const result = buildMfValueSeries(
      [tx('A', 'credit', '2024-01-01', 10, 1000), tx('A', 'debit', '2024-01-03', 4, 480)],
      funds,
      {
        1: navs([
          ['01-01-2024', 100],
          ['03-01-2024', 120],
        ]),
      },
      today
    );
    const { valuation, invested } = result.byFund.A;
    expect(valueOn(valuation, '2024-01-02')).toBe(1000);
    expect(valueOn(valuation, '2024-01-03')).toBe(720);
    expect(valueOn(invested, '2024-01-03')).toBe(600);
  });

  it('stops valuing a fund once every unit is sold', () => {
    const result = buildMfValueSeries(
      [tx('A', 'credit', '2024-01-01', 10, 1000), tx('A', 'debit', '2024-01-03', 10, 1100)],
      funds,
      { 1: navs([['01-01-2024', 100]]) },
      today
    );
    expect(result.byFund.A.valuation.map(([timestamp]) => timestamp)).toEqual([
      at('2024-01-01'),
      at('2024-01-02'),
    ]);
  });

  it('sums funds into the combined series', () => {
    const result = buildMfValueSeries(
      [tx('A', 'credit', '2024-01-01', 10, 1000), tx('B', 'credit', '2024-01-02', 5, 250)],
      funds,
      {
        1: navs([['01-01-2024', 100]]),
        2: navs([['02-01-2024', 50]]),
      },
      today
    );
    const { valuation, invested } = result.combined;
    expect(valueOn(valuation, '2024-01-01')).toBe(1000);
    expect(valueOn(valuation, '2024-01-02')).toBe(1250);
    expect(valueOn(invested, '2024-01-01')).toBe(1000);
    expect(valueOn(invested, '2024-01-04')).toBe(1250);
  });

  it('skips funds without NAV history', () => {
    const result = buildMfValueSeries(
      [tx('A', 'credit', '2024-01-01', 10, 1000)],
      funds,
      {},
      today
    );
    expect(result.byFund).toEqual({});
    expect(result.combined.valuation).toEqual([]);
  });
});
