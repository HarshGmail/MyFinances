import { describe, expect, it } from 'vitest';
import { closePriceSeries, combinedStockValueSeries } from '../portfolioSeries';
import { StockData, StocksPortfolioItem } from '../../types';

const SECONDS = 1000;

function chart(timestamps: number[], closes: (number | null)[]): StockData {
  return {
    chart: { result: [{ timestamp: timestamps, indicators: { quote: [{ close: closes }] } }] },
  } as unknown as StockData;
}

function holding(stockName: string, numOfShares: number): StocksPortfolioItem {
  return { stockName, numOfShares } as StocksPortfolioItem;
}

describe('combinedStockValueSeries', () => {
  it('sums holdings per timestamp and sorts by time', () => {
    const series = combinedStockValueSeries(
      [holding('A', 2), holding('B', 10)],
      { A: chart([200, 100], [11, 10]), B: chart([100, 200], [1, 2]) },
      0
    );
    expect(series).toEqual([
      { x: 100 * SECONDS, y: 2 * 10 + 10 * 1 },
      { x: 200 * SECONDS, y: 2 * 11 + 10 * 2 },
    ]);
  });

  it('skips missing closes, points before the window and stocks without data', () => {
    const series = combinedStockValueSeries(
      [holding('A', 1), holding('MISSING', 5)],
      { A: chart([100, 200, 300], [10, null, 30]) },
      150 * SECONDS
    );
    expect(series).toEqual([{ x: 300 * SECONDS, y: 30 }]);
  });
});

describe('closePriceSeries', () => {
  const istMorning = Date.UTC(2026, 5, 10, 4, 0) / SECONDS;
  const istNight = Date.UTC(2026, 5, 10, 14, 0) / SECONDS;
  const previousDayMorning = Date.UTC(2026, 5, 9, 4, 0) / SECONDS;

  it('returns every non-null close when not limited to a session', () => {
    const series = closePriceSeries(
      {
        timestamp: [previousDayMorning, istMorning, istNight],
        indicators: { quote: [{ close: [1, null, 3] }] },
      },
      false
    );
    expect(series.map((point) => point.y)).toEqual([1, 3]);
  });

  it('keeps only NSE session hours of the latest IST day', () => {
    const series = closePriceSeries(
      {
        timestamp: [previousDayMorning, istMorning, istNight],
        indicators: { quote: [{ close: [1, 2, 3] }] },
      },
      true
    );
    expect(series).toEqual([{ x: istMorning * SECONDS, y: 2 }]);
  });

  it('handles a missing result', () => {
    expect(closePriceSeries(undefined, true)).toEqual([]);
  });
});
