import { describe, expect, it } from 'vitest';
import { buildMFMetricCards, computeMFMetrics, getMFVerdict } from '../mfMetrics';
import { MutualFundNavHistoryData } from '../../types';

const ANNUAL_GROWTH = 1.1;

function navDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}-${month}-${date.getFullYear()}`;
}

function monthlyNavHistory(firstNavDate: Date, months: number): MutualFundNavHistoryData[] {
  const history: MutualFundNavHistoryData[] = [];
  for (let month = 0; month <= months; month++) {
    const date = new Date(firstNavDate.getFullYear(), firstNavDate.getMonth() + month, 1);
    history.push({ date: navDate(date), nav: String(100 * ANNUAL_GROWTH ** (month / 12)) });
  }
  return history.reverse();
}

function dailyNavHistory(navs: number[], lastDate: Date): MutualFundNavHistoryData[] {
  return navs
    .map((nav, index) => {
      const date = new Date(lastDate);
      date.setDate(lastDate.getDate() - (navs.length - 1 - index));
      return { date: navDate(date), nav: String(nav) };
    })
    .reverse();
}

describe('computeMFMetrics', () => {
  it('computes trailing and inception CAGR for a mature fund', () => {
    const metrics = computeMFMetrics(monthlyNavHistory(new Date(2019, 0, 1), 72), null);
    expect(metrics.cagr1Y).toBeCloseTo(0.1, 6);
    expect(metrics.cagr3Y).toBeCloseTo(0.1, 6);
    expect(metrics.cagr5Y).toBeCloseTo(0.1, 6);
    expect(metrics.cagrInception).toBeCloseTo(0.1, 3);
    expect(metrics.inceptionDate).toBe('01-01-2019');
  });

  it('leaves 3Y and 5Y CAGR empty for a fund younger than the window', () => {
    const metrics = computeMFMetrics(monthlyNavHistory(new Date(2024, 0, 1), 24), null);
    expect(metrics.cagr1Y).toBeCloseTo(0.1, 6);
    expect(metrics.cagr3Y).toBeNull();
    expect(metrics.cagr5Y).toBeNull();
    const labels = buildMFMetricCards(metrics).map((card) => card.label);
    expect(labels).toContain('1Y CAGR');
    expect(labels).not.toContain('3Y CAGR');
    expect(labels).not.toContain('5Y CAGR');
  });

  it('does not annualise a fund that is only days old', () => {
    const metrics = computeMFMetrics(
      dailyNavHistory(
        [10, 10.1, 10.2, 10.15, 10.3, 10.4, 10.35, 10.5, 10.6, 10.7],
        new Date(2026, 5, 10)
      ),
      null
    );
    expect(metrics.cagrInception).toBeNull();
    expect(metrics.cagr1Y).toBeNull();
    expect(metrics.sharpeRatio).toBeNull();
  });

  it('reports the one-day change, max drawdown and fund metadata', () => {
    const metrics = computeMFMetrics(
      dailyNavHistory([100, 120, 90, 110, 99], new Date(2026, 5, 10)),
      {
        fund_house: 'House',
        scheme_category: 'Equity',
        scheme_type: 'Open Ended',
        isin_growth: 'INF000',
      } as never
    );
    expect(metrics.currentNAV).toBe(99);
    expect(metrics.change1D).toBeCloseTo(-11, 6);
    expect(metrics.changePct1D).toBeCloseTo(-0.1, 6);
    expect(metrics.maxDrawdown).toBeCloseTo(-0.25, 6);
    expect(metrics.fundHouse).toBe('House');
    expect(metrics.isin).toBe('INF000');
  });

  it('measures YTD from the last NAV on or before 1 January', () => {
    const history = [
      { date: '10-03-2026', nav: '121' },
      { date: '02-01-2026', nav: '111' },
      { date: '31-12-2025', nav: '110' },
    ];
    expect(computeMFMetrics(history, null).ytdReturn).toBeCloseTo(0.1, 6);
  });
});

describe('getMFVerdict', () => {
  it('ignores missing values and grades known metrics', () => {
    expect(getMFVerdict('cagr1Y', null)).toBeNull();
    expect(getMFVerdict('cagr1Y', 0.25)?.text).toBe('Excellent returns');
    expect(getMFVerdict('maxDrawdown', -0.4)?.text).toBe('High drawdown risk — volatile');
    expect(getMFVerdict('unknown', 1)).toBeNull();
  });
});
