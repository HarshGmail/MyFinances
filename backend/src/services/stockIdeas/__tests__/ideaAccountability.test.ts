import { describe, expect, it } from 'vitest';
import {
  AccountabilityIdea,
  averageCostBefore,
  HYPOTHETICAL_BUDGET_PER_IDEA_INR,
  PositionTransaction,
  summariseAccountability,
} from '../ideaAccountability';
import { NiftySeries } from '../niftyBenchmark';
import { chargesForSide, DEFAULT_TRADING_COST_SETTINGS, roundTripCharges } from '../tradingCosts';

function tx(
  id: string,
  type: 'credit' | 'debit',
  date: string,
  numOfShares: number,
  amount: number
): PositionTransaction {
  return { id, stockName: 'INFY', type, date: new Date(date), numOfShares, amount };
}

const ISSUED_ON = '2026-12-01';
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
      nifty: null,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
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
          issuedOn: ISSUED_ON,
          closedOn: null,
          takenTransactionIds: ['buy-1'],
        },
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'TRIM',
          status: 'target_hit',
          priceAtIssue: 100,
          closePrice: 120,
          issuedOn: ISSUED_ON,
          closedOn: null,
          takenTransactionIds: ['sell-1'],
        },
      ],
      transactions,
      currentPrices: { INFY: 120 },
      nifty: null,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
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
          issuedOn: ISSUED_ON,
          closedOn: null,
          takenTransactionIds: ['sell-1'],
        },
      ],
      transactions,
      currentPrices: { INFY: 130 },
      nifty: null,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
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
          issuedOn: ISSUED_ON,
          closedOn: null,
          takenTransactionIds: [],
        },
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'HOLD',
          status: 'open',
          priceAtIssue: 100,
          closePrice: null,
          issuedOn: ISSUED_ON,
          closedOn: null,
          takenTransactionIds: [],
        },
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'BUY',
          status: 'replaced',
          priceAtIssue: 100,
          closePrice: null,
          issuedOn: ISSUED_ON,
          closedOn: null,
          takenTransactionIds: [],
        },
        {
          symbol: 'INFY',
          source: 'ai',
          action: 'BUY',
          status: 'not_triggered',
          priceAtIssue: 100,
          closePrice: null,
          issuedOn: ISSUED_ON,
          closedOn: null,
          takenTransactionIds: [],
        },
      ],
      transactions: [],
      currentPrices: { INFY: 120 },
      nifty: null,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
    });
    const shares = HYPOTHETICAL_BUDGET_PER_IDEA_INR / 100;
    expect(summary.paper).toMatchObject({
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
      nifty: null,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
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
    issuedOn: ISSUED_ON,
    closedOn: null,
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
      nifty: null,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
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

describe('summariseAccountability net of costs and against Nifty', () => {
  const NIFTY: NiftySeries = [
    { date: '2025-01-01', close: 10000 },
    { date: '2026-12-01', close: 11000 },
    { date: '2026-12-10', close: 11000 },
    { date: '2026-12-20', close: 11500 },
    { date: '2026-12-27', close: 12000 },
  ];
  const takenBuy = tx('buy-1', 'credit', '2026-12-10T05:00:00Z', 100, 10000);
  const takenSell = tx('sell-1', 'debit', '2026-12-20T05:00:00Z', 40, 5000);
  const takenIdea: AccountabilityIdea = {
    symbol: 'INFY',
    source: 'ai',
    action: 'BUY',
    status: 'open',
    priceAtIssue: 100,
    closePrice: null,
    issuedOn: '2026-12-09',
    closedOn: null,
    takenTransactionIds: ['buy-1', 'sell-1'],
  };

  function summarise(nifty: NiftySeries | null) {
    return summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [],
      ideas: [takenIdea],
      transactions: [takenBuy, takenSell],
      currentPrices: { INFY: 120 },
      nifty,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
    });
  }

  it('subtracts charges and short term tax from the taken profit', () => {
    const { taken } = summarise(NIFTY);
    const unrealisedGain = 100 * 120 - 10000;
    const realisedGain = 5000 - 100 * 40;
    expect(taken.unrealisedInr).toBe(unrealisedGain);
    expect(taken.realisedInr).toBe(realisedGain);
    const buyCharges = roundTripCharges(10000, 12000, DEFAULT_TRADING_COST_SETTINGS).total;
    const sellCharges = chargesForSide('sell', 5000, DEFAULT_TRADING_COST_SETTINGS).total;
    expect(taken.chargesInr).toBeCloseTo(buyCharges + sellCharges, 2);
    expect(taken.estimatedTaxInr).toBeCloseTo((unrealisedGain + realisedGain) * 0.2 * 1.04, 2);
    expect(taken.netPnlInr).toBeCloseTo(
      unrealisedGain + realisedGain - taken.chargesInr - taken.estimatedTaxInr,
      2
    );
  });

  it('values the same rupees in Nifty over the same buy to sell dates', () => {
    const { taken } = summarise(NIFTY);
    const niftyOnBuy = 10000 * ((12000 - 11000) / 11000);
    const niftyOnSell = 100 * 40 * ((11500 - 11000) / 11000);
    expect(taken.niftyPnlInr).toBeCloseTo(niftyOnBuy + niftyOnSell, 2);
    expect(taken.netVsNiftyInr).toBeCloseTo(taken.netPnlInr - (taken.niftyPnlInr ?? 0), 2);
  });

  it('returns null benchmark fields but keeps costs when Nifty could not be fetched', () => {
    const summary = summarise(null);
    expect(summary.taken.niftyPnlInr).toBeNull();
    expect(summary.taken.netVsNiftyInr).toBeNull();
    expect(summary.taken.netPnlInr).toBeLessThan(summary.taken.pnlInr);
    const [ai] = summary.bySource;
    expect(ai.benchmarkComparedCount).toBe(0);
    expect(ai.averageNiftyReturnPercent).toBeNull();
  });

  it('applies long term tax when the sale is more than twelve months after the buy', () => {
    const oldBuy = tx('old-buy', 'credit', '2025-06-01T05:00:00Z', 10, 1000);
    const lateSell = tx('late-sell', 'debit', '2026-12-01T05:00:00Z', 10, 2000);
    const summary = summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [],
      ideas: [{ ...takenIdea, status: 'target_hit', takenTransactionIds: ['late-sell'] }],
      transactions: [oldBuy, lateSell],
      currentPrices: { INFY: 200 },
      nifty: NIFTY,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
    });
    expect(summary.taken.estimatedTaxInr).toBeCloseTo(1000 * 0.125 * 1.04, 2);
  });

  it('nets a taken loss against a taken gain of the same tax type before taxing', () => {
    const winningBuy = {
      ...tx('win-buy', 'credit', '2026-12-02T05:00:00Z', 10, 1000),
      stockName: 'TCS',
    };
    const winningSell = {
      ...tx('win-sell', 'debit', '2026-12-05T05:00:00Z', 10, 1600),
      stockName: 'TCS',
    };
    const losingBuy = tx('lose-buy', 'credit', '2026-12-02T05:00:00Z', 10, 1000);
    const losingSell = tx('lose-sell', 'debit', '2026-12-05T05:00:00Z', 10, 700);
    const summary = summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [],
      ideas: [
        { ...takenIdea, symbol: 'TCS', status: 'target_hit', takenTransactionIds: ['win-sell'] },
        { ...takenIdea, status: 'target_hit', takenTransactionIds: ['lose-sell'] },
      ],
      transactions: [winningBuy, winningSell, losingBuy, losingSell],
      currentPrices: {},
      nifty: NIFTY,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
    });
    expect(summary.taken.realisedInr).toBe(600 - 300);
    expect(summary.taken.estimatedTaxInr).toBeCloseTo(300 * 0.2 * 1.04, 2);
  });

  it('reports paper charges, tax and a net figure', () => {
    const summary = summariseAccountability({
      now: NOW,
      monthStart: MONTH_START,
      runs: [],
      ideas: [{ ...takenIdea, takenTransactionIds: [] }],
      transactions: [],
      currentPrices: { INFY: 120 },
      nifty: NIFTY,
      costSettings: DEFAULT_TRADING_COST_SETTINGS,
    });
    const { paper } = summary;
    expect(paper.pnlInr).toBe(2000);
    expect(paper.estimatedTaxInr).toBeCloseTo(2000 * 0.2 * 1.04, 2);
    expect(paper.netPnlInr).toBeCloseTo(paper.pnlInr - paper.chargesInr - paper.estimatedTaxInr, 2);
    expect(summary.costAssumptions.ltcgExemptionApplied).toBe(false);
  });
});
