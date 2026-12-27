import { describe, expect, it } from 'vitest';
import { DailyBar } from '../tradeLevels';
import {
  evaluateIdea,
  signedReturnPercent,
  summariseTrackRecord,
  TrackedIdea,
  TrackRecordRow,
} from '../ideaEvaluation';

const ISSUED_ON = '2026-01-05';
const FAR_HORIZON = '2026-03-02';

function bar(date: string, low: number, high: number, close = (low + high) / 2): DailyBar {
  return { date, open: close, high, low, close };
}

function tradingDays(startDay: number, count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const day = startDay + index;
    return `2026-01-${String(day).padStart(2, '0')}`;
  });
}

function buyIdea(overrides: Partial<TrackedIdea> = {}): TrackedIdea {
  return {
    action: 'BUY',
    entryLow: 1480,
    entryHigh: 1510,
    target: 1640,
    stop: 1430,
    priceAtIssue: 1495,
    issuedOn: ISSUED_ON,
    horizonEndsOn: FAR_HORIZON,
    ...overrides,
  };
}

describe('evaluateIdea for BUY and ADD', () => {
  it('marks target_hit when a later high reaches the target', () => {
    const [entryDay, rallyDay] = tradingDays(6, 2);
    const outcome = evaluateIdea(
      buyIdea(),
      [bar(entryDay, 1490, 1505), bar(rallyDay, 1500, 1650)],
      '2026-01-10'
    );
    expect(outcome).toEqual({ status: 'target_hit', closedOn: rallyDay, closePrice: 1640 });
  });

  it('marks stop_hit when a later low breaks the stop', () => {
    const [entryDay, dropDay] = tradingDays(6, 2);
    const outcome = evaluateIdea(
      buyIdea(),
      [bar(entryDay, 1490, 1505), bar(dropDay, 1420, 1460)],
      '2026-01-10'
    );
    expect(outcome).toEqual({ status: 'stop_hit', closedOn: dropDay, closePrice: 1430 });
  });

  it('expires as not_triggered when the entry zone is never touched in ten trading days', () => {
    const days = tradingDays(6, 10);
    const bars = days.map((day) => bar(day, 1600, 1650));
    const outcome = evaluateIdea(buyIdea(), bars, '2026-01-20');
    expect(outcome).toEqual({
      status: 'not_triggered',
      closedOn: days[9],
      closePrice: null,
    });
  });

  it('keeps the idea open while the entry window is still running', () => {
    const bars = tradingDays(6, 4).map((day) => bar(day, 1600, 1650));
    expect(evaluateIdea(buyIdea(), bars, '2026-01-10')).toBeNull();
  });

  it('expires at the end of the horizon when neither level is reached', () => {
    const [entryDay] = tradingDays(6, 1);
    const outcome = evaluateIdea(
      buyIdea({ horizonEndsOn: '2026-01-12' }),
      [bar(entryDay, 1490, 1505, 1500)],
      '2026-01-13'
    );
    expect(outcome).toEqual({ status: 'expired', closedOn: '2026-01-13', closePrice: 1500 });
  });

  it('ignores highs that happen after the horizon ended', () => {
    const [entryDay, lateDay] = tradingDays(6, 2);
    const outcome = evaluateIdea(
      buyIdea({ horizonEndsOn: entryDay }),
      [bar(entryDay, 1490, 1505), bar(lateDay, 1500, 1700)],
      '2026-01-08'
    );
    expect(outcome?.status).toBe('expired');
  });
});

describe('evaluateIdea for TRIM and SELL', () => {
  const sellIdea = (action: 'TRIM' | 'SELL', priceAtIssue: number): TrackedIdea => ({
    action,
    entryLow: 1600,
    entryHigh: 1620,
    target: 1500,
    stop: null,
    priceAtIssue,
    issuedOn: ISSUED_ON,
    horizonEndsOn: FAR_HORIZON,
  });

  function twentyDayBars(finalClose: number): DailyBar[] {
    const days = Array.from({ length: 20 }, (_, index) =>
      new Date(Date.UTC(2026, 0, 6 + index)).toISOString().slice(0, 10)
    );
    return days.map((day, index) => {
      const close = index === 19 ? finalClose : 1600;
      return bar(day, close - 1, close + 1, close);
    });
  }

  it('judges a SELL correct when the price 20 trading days later is lower', () => {
    const outcome = evaluateIdea(sellIdea('SELL', 1600), twentyDayBars(1550), '2026-02-10');
    expect(outcome?.status).toBe('target_hit');
    expect(outcome?.closePrice).toBe(1550);
  });

  it('judges a TRIM wrong when the price 20 trading days later is higher', () => {
    const outcome = evaluateIdea(sellIdea('TRIM', 1600), twentyDayBars(1650), '2026-02-10');
    expect(outcome?.status).toBe('stop_hit');
  });

  it('keeps a SELL open before 20 trading days have passed', () => {
    expect(
      evaluateIdea(sellIdea('SELL', 1600), twentyDayBars(1550).slice(0, 5), '2026-01-12')
    ).toBeNull();
  });
});

describe('evaluateIdea for HOLD', () => {
  const holdIdea: TrackedIdea = {
    action: 'HOLD',
    entryLow: 1480,
    entryHigh: 1510,
    target: 1640,
    stop: null,
    priceAtIssue: 1495,
    issuedOn: ISSUED_ON,
    horizonEndsOn: '2026-01-20',
  };

  it('stays open until the horizon ends', () => {
    expect(evaluateIdea(holdIdea, [], '2026-01-19')).toBeNull();
  });

  it('expires at the horizon end', () => {
    expect(evaluateIdea(holdIdea, [], '2026-01-20')).toEqual({
      status: 'expired',
      closedOn: '2026-01-20',
      closePrice: null,
    });
  });
});

describe('signedReturnPercent', () => {
  it('reports a rising price as a gain for a buy', () => {
    expect(signedReturnPercent('BUY', 100, 110)).toBeCloseTo(10, 10);
  });

  it('reports a falling price as a gain for a sell', () => {
    expect(signedReturnPercent('SELL', 100, 90)).toBeCloseTo(10, 10);
  });

  it('returns null without a close price or for HOLD', () => {
    expect(signedReturnPercent('BUY', 100, null)).toBeNull();
    expect(signedReturnPercent('HOLD', 100, 110)).toBeNull();
  });
});

describe('summariseTrackRecord', () => {
  const rows: TrackRecordRow[] = [
    { style: 'swing', action: 'BUY', status: 'target_hit', priceAtIssue: 100, closePrice: 110 },
    { style: 'swing', action: 'BUY', status: 'target_hit', priceAtIssue: 100, closePrice: 105 },
    { style: 'swing', action: 'BUY', status: 'stop_hit', priceAtIssue: 100, closePrice: 95 },
    { style: 'swing', action: 'BUY', status: 'not_triggered', priceAtIssue: 100, closePrice: null },
    { style: 'swing', action: 'BUY', status: 'open', priceAtIssue: 100, closePrice: null },
    { style: 'longTerm', action: 'BUY', status: 'expired', priceAtIssue: 100, closePrice: 120 },
  ];

  it('computes hit rate over resolved ideas only and counts open ones', () => {
    const [swing] = summariseTrackRecord(rows);
    expect(swing.style).toBe('swing');
    expect(swing.openCount).toBe(1);
    expect(swing.closedCount).toBe(4);
    expect(swing.resolvedCount).toBe(3);
    expect(swing.hitRatePercent).toBeCloseTo((2 / 3) * 100, 10);
  });

  it('averages signed returns across closed ideas', () => {
    const [swing] = summariseTrackRecord(rows);
    expect(swing.averageReturnPercent).toBeCloseTo((10 + 5 - 5) / 3, 10);
  });

  it('reports no hit rate when nothing has resolved', () => {
    const [, longTerm] = summariseTrackRecord(rows);
    expect(longTerm.hitRatePercent).toBeNull();
    expect(longTerm.averageReturnPercent).toBeCloseTo(20, 10);
  });
});
