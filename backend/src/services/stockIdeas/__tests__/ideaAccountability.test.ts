import { describe, expect, it } from 'vitest';
import {
  AccountabilityIdea,
  averageCostBefore,
  HYPOTHETICAL_BUDGET_PER_IDEA_INR,
  PositionTransaction,
  summariseAccountability,
} from '../ideaAccountability';

function tx(
  id: string,
  type: 'credit' | 'debit',
  date: string,
  numOfShares: number,
  amount: number
): PositionTransaction {
  return { id, stockName: 'INFY', type, date: new Date(date), numOfShares, amount };
}

const NOW = new Date('2026-12-27T06:00:00Z');
const MONTH_START = new Date('2026-11-30T18:30:00Z');

describe('averageCostBefore', () => {
  it('blends buys into an average cost and keeps it through a partial sale', () => {
    const transactions = [
      tx('a', 'credit', '2026-01-01', 10, 1000),
      tx('b', 'credit', '2026-02-01', 10, 2000),
      tx('c', 'debit', '2026-03-01', 5, 800),
    ];
    expect(averageCostBefore(transactions, new Date('2026-12-01'))).toEqual({
      shares: 15,
      averageCost: 150,
    });
  });

  it('ignores transactions on or after the cutoff', () => {
    const transactions = [tx('a', 'credit', '2026-01-01', 10, 1000)];
    expect(averageCostBefore(transactions, new Date('2026-01-01'))).toEqual({
      shares: 0,
      averageCost: 0,
    });
  });
});

describe('summariseAccountability', () => {
  const transactions = [
    tx('buy-1', 'credit', '2026-12-10', 10, 1000),
    tx('sell-1', 'debit', '2026-12-20', 4, 520),
  ];

  it('reports AI spend in total and this month, with cost per idea', () => {
    const summary = summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [
        { startedAt: new Date('2026-11-15T10:00:00Z'), costInr: 10, ideaCount: 2 },
        { startedAt: new Date('2026-12-15T10:00:00Z'), costInr: 30, ideaCount: 3 },
      ],
      ideas: [],
      transactions: [],
      currentPrices: {},
    });
    expect(summary.aiSpend).toEqual({
      allTimeInr: 40,
      thisMonthInr: 30,
      runCount: 2,
      ideaCount: 5,
      costPerIdeaInr: 8,
    });
  });

  it('values a taken buy at the current price and a taken sell against average cost', () => {
    const summary = summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [{ startedAt: new Date('2026-12-15T10:00:00Z'), costInr: 40, ideaCount: 2 }],
      ideas: [
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'BUY',
          status: 'open',
          priceAtIssue: 100,
          closePrice: null,
          takenTransactionIds: ['buy-1'],
        },
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'TRIM',
          status: 'target_hit',
          priceAtIssue: 100,
          closePrice: 120,
          takenTransactionIds: ['sell-1'],
        },
      ],
      transactions,
      currentPrices: { INFY: 120 },
    });
    expect(summary.taken.count).toBe(2);
    expect(summary.taken.unrealisedInr).toBe(200);
    expect(summary.taken.realisedInr).toBe(120);
    expect(summary.taken.pnlInr).toBe(320);
    expect(summary.taken.roiPercent).toBe(800);
  });

  it('computes realised profit on a taken sell using the average cost before it', () => {
    const summary = summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [],
      ideas: [
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'SELL',
          status: 'stop_hit',
          priceAtIssue: 100,
          closePrice: 130,
          takenTransactionIds: ['sell-1'],
        },
      ],
      transactions,
      currentPrices: { INFY: 130 },
    });
    expect(summary.taken.realisedInr).toBe(520 - 4 * 100);
    expect(summary.taken.roiPercent).toBeNull();
  });

  it('marks paper P&L as hypothetical and skips HOLD, replaced and not-triggered ideas', () => {
    const summary = summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [],
      ideas: [
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'BUY',
          status: 'open',
          priceAtIssue: 100,
          closePrice: null,
          takenTransactionIds: [],
        },
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'HOLD',
          status: 'open',
          priceAtIssue: 100,
          closePrice: null,
          takenTransactionIds: [],
        },
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'BUY',
          status: 'replaced',
          priceAtIssue: 100,
          closePrice: null,
          takenTransactionIds: [],
        },
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'BUY',
          status: 'not_triggered',
          priceAtIssue: 100,
          closePrice: null,
          takenTransactionIds: [],
        },
      ],
      transactions: [],
      currentPrices: { INFY: 120 },
    });
    const shares = HYPOTHETICAL_BUDGET_PER_IDEA_INR / 100;
    expect(summary.paper).toEqual({
      label: 'hypothetical',
      budgetPerIdeaInr: HYPOTHETICAL_BUDGET_PER_IDEA_INR,
      ideaCount: 1,
      pnlInr: shares * 20,
    });
  });

  it('reports no ROI when nothing has been spent on AI', () => {
    const summary = summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [],
      ideas: [],
      transactions: [],
      currentPrices: {},
    });
    expect(summary.taken.roiPercent).toBeNull();
    expect(summary.aiSpend.costPerIdeaInr).toBeNull();
  });
});

describe('summariseAccountability per source', () => {
  const baseIdea = {
    symbol: 'INFY',
    action: 'BUY' as const,
    status: 'target_hit' as const,
    priceAtIssue: 100,
    closePrice: 110,
    takenTransactionIds: [],
  };

  function summarise(ideas: AccountabilityIdea[], costInr = 0) {
    return summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: costInr ? [{ startedAt: NOW, costInr, ideaCount: 1 }] : [],
      ideas,
      transactions: [],
      currentPrices: {},
    });
  }

  it('groups ai, levels and external ideas, splitting external by source model', () => {
    const summary = summarise([
      { ...baseIdea, source: 'external', sourceModel: 'claude-opus-5-5' },
      { ...baseIdea, source: 'ai' },
      { ...baseIdea, source: 'external', sourceModel: 'gpt-x' },
      { ...baseIdea, source: 'levels' },
      { ...baseIdea, source: 'external', sourceModel: 'claude-opus-5-5' },
    ]);
    expect(
      summary.bySource.map((group) => [group.source, group.sourceModel, group.ideaCount])
    ).toEqual([
      ['ai', null, 1],
      ['levels', null, 1],
      ['external', 'claude-opus-5-5', 2],
      ['external', 'gpt-x', 1],
    ]);
  });

  it('reports hit rate, average return and paper profit for each source', () => {
    const summary = summarise([
      { ...baseIdea, source: 'external', sourceModel: 'claude-opus-5-5' },
      {
        ...baseIdea,
        source: 'external',
        sourceModel: 'claude-opus-5-5',
        status: 'stop_hit',
        closePrice: 90,
      },
      { ...baseIdea, source: 'ai', closePrice: 120 },
    ]);
    const external = summary.bySource.find((group) => group.source === 'external');
    expect(external).toMatchObject({
      closedCount: 2,
      resolvedCount: 2,
      hits: 1,
      hitRatePercent: 50,
      averageReturnPercent: 0,
    });
    expect(external?.paper.pnlInr).toBe(0);
    const ai = summary.bySource.find((group) => group.source === 'ai');
    expect(ai).toMatchObject({ hitRatePercent: 100, averageReturnPercent: 20 });
  });

  it('charges AI spend to the ai source only so external ideas never distort cost or ROI', () => {
    const summary = summarise(
      [
        { ...baseIdea, source: 'ai' },
        { ...baseIdea, source: 'external', sourceModel: 'claude-opus-5-5' },
      ],
      50
    );
    expect(summary.bySource.map((group) => group.costInr)).toEqual([50, 0]);
    expect(summary.aiSpend.allTimeInr).toBe(50);
    expect(summary.aiSpend.runCount).toBe(1);
    expect(summary.bySource[1].taken.roiPercent).toBeNull();
  });

  it('keeps the existing totals unchanged when external ideas are present', () => {
    const withExternal = summarise([
      { ...baseIdea, source: 'ai' },
      { ...baseIdea, source: 'external', sourceModel: 'claude-opus-5-5' },
    ]);
    expect(withExternal.paper.ideaCount).toBe(2);
    expect(withExternal.aiSpend.costPerIdeaInr).toBeNull();
  });
});
