import { describe, expect, it } from 'vitest';
import { averageCostPosition, DUST_UNITS } from '../averageCost';
import {
  groupCryptoHoldings,
  heldCoinSymbols,
  summariseCryptoPositions,
  valueCryptoHoldings,
} from '../cryptoHoldings';
import {
  computeGoldStats,
  goldCostBasis,
  netGoldInvested,
  totalGoldGrams,
} from '../goldCategories';
import { calcMFPortfolio, summariseMfRows } from '../portfolioCalculations';
import {
  CryptoTransaction,
  GoldTransaction,
  MutualFundInfo,
  MutualFundTransaction,
} from '../../types';

function cryptoTx(overrides: Partial<CryptoTransaction>): CryptoTransaction {
  return {
    _id: 'c',
    type: 'credit',
    date: '2024-01-01',
    coinPrice: 0,
    quantity: 1,
    amount: 100000,
    coinName: 'Bitcoin',
    coinSymbol: 'BTC',
    ...overrides,
  };
}

function goldTx(overrides: Partial<GoldTransaction>): GoldTransaction {
  return {
    id: 'g',
    type: 'credit',
    date: '2024-01-01',
    goldPrice: 7000,
    quantity: 1,
    amount: 7000,
    tax: 0,
    ...overrides,
  };
}

describe('average cost position', () => {
  it('reduces cost by units sold times average cost, not by proceeds', () => {
    const position = averageCostPosition([
      { date: '2024-01-01', units: 10, cost: 1000 },
      { date: '2024-02-01', units: 10, cost: 3000 },
      { date: '2024-03-01', units: -5, cost: 0 },
    ]);
    expect(position.units).toBe(15);
    expect(position.avgCost).toBeCloseTo(200, 6);
    expect(position.costBasis).toBeCloseTo(3000, 6);
  });

  it('starts a fresh average after a full exit', () => {
    const position = averageCostPosition([
      { date: '2024-01-01', units: 1, cost: 100 },
      { date: '2024-02-01', units: -1, cost: 0 },
      { date: '2024-03-01', units: 1, cost: 300 },
    ]);
    expect(position.costBasis).toBe(300);
  });

  it('orders by date and applies a same-day buy before a sell', () => {
    const position = averageCostPosition([
      { date: '2024-01-02', units: -1, cost: 0 },
      { date: '2024-01-02', units: 2, cost: 200 },
    ]);
    expect(position.units).toBe(1);
    expect(position.costBasis).toBeCloseTo(100, 6);
  });

  it('treats floating-point leftovers as a closed position', () => {
    const position = averageCostPosition([
      { date: '2024-01-01', units: 0.1, cost: 10 },
      { date: '2024-01-01', units: 0.2, cost: 20 },
      { date: '2024-02-01', units: -0.3, cost: 0 },
    ]);
    expect(0.1 + 0.2 - 0.3).not.toBe(0);
    expect(position.units).toBe(0);
    expect(position.costBasis).toBe(0);
  });
});

describe('crypto holdings', () => {
  it('keeps cost basis positive after selling part at a profit', () => {
    const holdings = groupCryptoHoldings([
      cryptoTx({}),
      cryptoTx({ type: 'debit', quantity: 0.5, amount: 200000, date: '2024-06-01' }),
    ]);
    expect(holdings.BTC.units).toBe(0.5);
    expect(holdings.BTC.invested).toBeCloseTo(50000, 6);
  });

  it('drops coins whose remaining units are rounding dust', () => {
    const holdings = groupCryptoHoldings([
      cryptoTx({ quantity: 0.1, amount: 10 }),
      cryptoTx({ quantity: 0.2, amount: 20 }),
      cryptoTx({ type: 'debit', quantity: 0.3, amount: 40, date: '2024-02-01' }),
    ]);
    expect(Math.abs(holdings.BTC.units)).toBeLessThan(DUST_UNITS);
    expect(heldCoinSymbols(holdings)).toEqual([]);
  });

  it('values priced coins and flags unpriced ones instead of valuing them at ₹0', () => {
    const holdings = groupCryptoHoldings([
      cryptoTx({}),
      cryptoTx({ coinName: 'Ethereum', coinSymbol: 'ETH', quantity: 2, amount: 50000 }),
    ]);
    const positions = valueCryptoHoldings(holdings, { BTC: 150000, ETH: null });
    const btc = positions.find((p) => p.currency === 'BTC');
    const eth = positions.find((p) => p.currency === 'ETH');
    expect(btc).toMatchObject({ currentValue: 150000, profitLoss: 50000, isPriceAvailable: true });
    expect(btc?.profitLossPercentage).toBeCloseTo(50, 6);
    expect(eth).toMatchObject({ currentValue: 0, profitLoss: 0, isPriceAvailable: false });
  });

  it('leaves unpriced coins out of the summary and its XIRR', () => {
    const transactions = [
      cryptoTx({}),
      cryptoTx({ coinName: 'Ethereum', coinSymbol: 'ETH', quantity: 2, amount: 50000 }),
    ];
    const positions = valueCryptoHoldings(groupCryptoHoldings(transactions), { BTC: 110000 });
    const summary = summariseCryptoPositions(positions, transactions, new Date('2025-01-01'));
    expect(summary.invested).toBe(100000);
    expect(summary.currentValue).toBe(110000);
    expect(summary.profitLossPercentage).toBeCloseTo(10, 6);
    expect(summary.xirr).toBeCloseTo(10, 0);
    expect(summary.unpricedSymbols).toEqual(['ETH']);
  });
});

describe('gold holdings', () => {
  it('uses average cost for invested while XIRR keeps the real cash flows', () => {
    const transactions = [
      goldTx({ quantity: 2, amount: 14000 }),
      goldTx({ type: 'debit', quantity: 1, amount: 9000, date: '2025-01-01' }),
    ];
    expect(netGoldInvested(transactions)).toBe(5000);
    expect(goldCostBasis(transactions)).toBeCloseTo(7000, 6);
    const stats = computeGoldStats(transactions, 9000, new Date('2025-01-01'));
    expect(stats.totalGold).toBe(1);
    expect(stats.totalInvested).toBeCloseTo(7000, 6);
    expect(stats.avgPrice).toBeCloseTo(7000, 6);
    expect(stats.currentValue).toBe(9000);
    expect(stats.profitLoss).toBeCloseTo(2000, 6);
    expect(stats.xirrValue).toBeCloseTo(28.6, 0);
  });

  it('adds lease interest grams at zero cost and removes TDS grams at average cost', () => {
    const transactions = [
      goldTx({ quantity: 10, amount: 70000 }),
      goldTx({ category: 'lease_interest', quantity: 0.5, amount: 0, date: '2024-04-01' }),
      goldTx({
        type: 'debit',
        category: 'lease_tds',
        quantity: 0.05,
        amount: 0,
        date: '2024-04-01',
      }),
    ];
    expect(totalGoldGrams(transactions)).toBeCloseTo(10.45, 6);
    expect(goldCostBasis(transactions)).toBeCloseTo(70000 * (10.45 / 10.5), 6);
    const stats = computeGoldStats(transactions, 8000, new Date('2025-01-01'));
    expect(stats.currentValue).toBeCloseTo(10.45 * 8000, 6);
    expect(stats.xirrValue).not.toBeNull();
  });

  it('returns zeros with no transactions', () => {
    const stats = computeGoldStats([], 8000);
    expect(stats).toMatchObject({ totalGold: 0, totalInvested: 0, currentValue: 0, avgPrice: 0 });
    expect(stats.xirrValue).toBeNull();
  });
});

describe('mutual fund dust and unpriced funds', () => {
  const info = [
    { fundName: 'A', schemeNumber: 1 },
    { fundName: 'B', schemeNumber: 2 },
  ] as MutualFundInfo[];

  it('treats rounding leftovers as zero units', () => {
    const txns = [
      { fundName: 'A', type: 'credit', numOfUnits: 0.1, amount: 10, date: '2024-01-01' },
      { fundName: 'A', type: 'credit', numOfUnits: 0.2, amount: 20, date: '2024-01-01' },
      { fundName: 'A', type: 'debit', numOfUnits: 0.3, amount: 35, date: '2024-02-01' },
    ] as MutualFundTransaction[];
    const [fund] = calcMFPortfolio(txns, info, { 1: { nav: 100, navDate: '01-01-2025' } }).fundData;
    expect(fund.totalUnits).toBe(0);
    expect(fund.totalInvested).toBe(0);
  });

  it('excludes funds without a NAV from invested, value and XIRR', () => {
    const txns = [
      { fundName: 'A', type: 'credit', numOfUnits: 10, amount: 1000, date: '2024-01-01' },
      { fundName: 'B', type: 'credit', numOfUnits: 10, amount: 5000, date: '2024-01-01' },
    ] as MutualFundTransaction[];
    const rows = calcMFPortfolio(txns, info, {
      1: { nav: 110, navDate: '01-01-2025' },
      2: null,
    }).fundData;
    const summary = summariseMfRows(rows, txns, new Date('2025-01-01'));
    expect(summary.invested).toBe(1000);
    expect(summary.currentValue).toBe(1100);
    expect(summary.profitLossPercentage).toBeCloseTo(10, 6);
    expect(summary.xirr).toBeCloseTo(10, 0);
    expect(summary.unpricedFunds).toEqual(['B']);
  });
});
