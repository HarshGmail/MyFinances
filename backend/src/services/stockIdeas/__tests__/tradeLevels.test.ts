import { describe, expect, it } from 'vitest';
import {
  averageTrueRange,
  buildLongTermCandidate,
  buildSwingCandidate,
  buildTechnicalSnapshot,
  DailyBar,
  findPivots,
  longTermEntryZone,
  exponentialMovingAverage,
  relativeStrengthIndex,
  simpleMovingAverage,
  TechnicalSnapshot,
} from '../tradeLevels';

function barsFromCloses(closes: number[], range = 2): DailyBar[] {
  return closes.map((close, index) => ({
    date: `2026-01-${String(index + 1).padStart(2, '0')}`,
    open: close,
    high: close + range / 2,
    low: close - range / 2,
    close,
  }));
}

function snapshotFixture(overrides: Partial<TechnicalSnapshot> = {}): TechnicalSnapshot {
  return {
    lastClose: 100,
    lastDate: '2026-12-24',
    ema20: null,
    ema50: null,
    sma200: null,
    rsi14: null,
    atr14: 2,
    high52w: 130,
    low52w: 80,
    support: 99,
    resistance: null,
    swingLows: [{ index: 10, date: '2026-12-01', price: 98 }],
    swingHighs: [],
    ...overrides,
  };
}

describe('moving averages and RSI', () => {
  it('computes a simple moving average over the last window', () => {
    expect(simpleMovingAverage([1, 2, 3, 4, 5], 3)).toBe(4);
  });

  it('returns null when there are not enough closes', () => {
    expect(simpleMovingAverage([1, 2], 3)).toBeNull();
    expect(exponentialMovingAverage([1, 2], 3)).toBeNull();
  });

  it('keeps an exponential average flat for a flat series', () => {
    expect(exponentialMovingAverage(Array(10).fill(10), 3)).toBeCloseTo(10, 10);
  });

  it('reads RSI 100 for a rising series and 0 for a falling one', () => {
    const rising = Array.from({ length: 20 }, (_, index) => 100 + index);
    const falling = Array.from({ length: 20 }, (_, index) => 100 - index);
    expect(relativeStrengthIndex(rising)).toBe(100);
    expect(relativeStrengthIndex(falling)).toBe(0);
  });
});

describe('averageTrueRange', () => {
  it('equals the bar range when closes never gap', () => {
    expect(averageTrueRange(barsFromCloses(Array(30).fill(10), 2))).toBeCloseTo(2, 10);
  });

  it('includes overnight gaps in the true range', () => {
    const bars: DailyBar[] = [
      { date: '2026-01-01', open: 10, high: 10, low: 10, close: 10 },
      { date: '2026-01-02', open: 15, high: 16, low: 15, close: 16 },
    ];
    expect(averageTrueRange(bars, 1)).toBe(6);
  });
});

describe('findPivots', () => {
  it('finds a strict swing low with three bars on each side', () => {
    const lows = [12, 11, 10, 9, 8, 9, 10, 11, 12, 13, 14, 13, 12, 11, 10, 11, 12];
    const bars: DailyBar[] = lows.map((low, index) => ({
      date: `2026-02-${String(index + 1).padStart(2, '0')}`,
      open: low,
      high: low + 1,
      low,
      close: low,
    }));
    const pivots = findPivots(bars, 'low');
    expect(pivots).toEqual([{ index: 4, date: '2026-02-05', price: 8 }]);
  });
});

describe('buildTechnicalSnapshot', () => {
  it('refuses to build a snapshot from too little history', () => {
    expect(buildTechnicalSnapshot(barsFromCloses(Array(30).fill(10)))).toBeNull();
  });

  it('reports the 52-week range and the last close', () => {
    const closes = Array.from({ length: 80 }, (_, index) => 100 + index);
    const snapshot = buildTechnicalSnapshot(barsFromCloses(closes));
    expect(snapshot).not.toBeNull();
    expect(snapshot!.lastClose).toBe(179);
    expect(snapshot!.high52w).toBe(180);
    expect(snapshot!.low52w).toBe(99);
  });
});

describe('buildSwingCandidate', () => {
  it('builds an entry zone, a stop and two targets when reward:risk clears 1.5', () => {
    const candidate = buildSwingCandidate(
      snapshotFixture({
        resistance: 110,
        swingHighs: [{ index: 20, date: '2026-12-10', price: 110 }],
      })
    );
    expect(candidate).not.toBeNull();
    expect(candidate!.entryLow).toBe(99);
    expect(candidate!.entryHigh).toBe(100);
    expect(candidate!.stop).toBe(97);
    expect(candidate!.targets).toEqual([104.5, 110]);
    expect(candidate!.rewardRisk).toBe(4.2);
  });

  it('drops the setup when the nearest resistance gives reward:risk below 1.5', () => {
    const candidate = buildSwingCandidate(
      snapshotFixture({
        swingHighs: [{ index: 20, date: '2026-12-10', price: 102.5 }],
        resistance: 102.5,
      })
    );
    expect(candidate).toBeNull();
  });

  it('keeps the stop at least one ATR below entry when the swing low is close', () => {
    const candidate = buildSwingCandidate(
      snapshotFixture({
        resistance: 115,
        swingLows: [{ index: 10, date: '2026-12-01', price: 98.9 }],
        swingHighs: [{ index: 20, date: '2026-12-10', price: 115 }],
      })
    );
    expect(candidate).not.toBeNull();
    expect(candidate!.entryLow - candidate!.stop).toBeGreaterThanOrEqual(2);
  });

  it('falls back to the ATR stop when there is no swing low below entry', () => {
    const candidate = buildSwingCandidate(
      snapshotFixture({
        swingLows: [],
        resistance: 115,
        swingHighs: [{ index: 20, date: '2026-12-10', price: 115 }],
      })
    );
    expect(candidate).not.toBeNull();
    expect(candidate!.stop).toBe(96);
  });

  it('returns null when price is far above the nearest anchor', () => {
    expect(buildSwingCandidate(snapshotFixture({ lastClose: 110, support: 99 }))).toBeNull();
  });
});

describe('long-term candidates', () => {
  it('offers no buy-below price with fewer than three analysts', () => {
    const candidate = buildLongTermCandidate({
      targetMean: 1000,
      targetHigh: 1100,
      targetLow: 900,
      analystCount: 2,
    });
    expect(candidate.buyBelow).toBeNull();
    expect(longTermEntryZone(candidate)).toBeNull();
  });

  it('sets buy-below 15% under the mean target when three analysts cover the stock', () => {
    const candidate = buildLongTermCandidate({
      targetMean: 1000,
      targetHigh: 1100,
      targetLow: 900,
      analystCount: 3,
    });
    expect(candidate.buyBelow).toBe(850);
    expect(longTermEntryZone(candidate)).toEqual({ entryLow: 765, entryHigh: 850 });
  });
});
