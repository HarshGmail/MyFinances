import groupBy from 'lodash/groupBy';
import { CryptoTransaction } from '../types';
import { averageCostPosition } from './averageCost';
import { holdingXirrPercent } from './holdingXirr';

const PERCENT = 100;

export interface CryptoHolding {
  invested: number;
  units: number;
  coinName: string;
}

export function cryptoHoldingKey(tx: Pick<CryptoTransaction, 'coinSymbol' | 'coinName'>): string {
  return tx.coinSymbol?.toUpperCase() || tx.coinName?.toUpperCase();
}

function signedQuantity(tx: CryptoTransaction): number {
  const quantity = tx.quantity ?? 0;
  return tx.type === 'credit' ? quantity : -quantity;
}

export function groupCryptoHoldings(
  transactions: CryptoTransaction[]
): Record<string, CryptoHolding> {
  const grouped = groupBy(transactions, cryptoHoldingKey);
  const holdings: Record<string, CryptoHolding> = {};
  Object.entries(grouped).forEach(([symbol, txs]) => {
    const position = averageCostPosition(
      txs.map((tx) => ({
        date: tx.date,
        units: signedQuantity(tx),
        cost: tx.type === 'credit' ? tx.amount : 0,
      }))
    );
    holdings[symbol] = {
      invested: position.costBasis,
      units: position.units,
      coinName: txs[txs.length - 1].coinName,
    };
  });
  return holdings;
}

export function heldCoinSymbols(holdings: Record<string, CryptoHolding>): string[] {
  return Object.entries(holdings)
    .filter(([, holding]) => holding.units > 0)
    .map(([symbol]) => symbol);
}

export interface CryptoPosition {
  coinName: string;
  currency: string;
  balance: number;
  currentPrice: number;
  investedAmount: number;
  currentValue: number;
  profitLoss: number;
  profitLossPercentage: number;
  isPriceAvailable: boolean;
}

function isUsablePrice(price: number | null | undefined): price is number {
  return typeof price === 'number' && Number.isFinite(price) && price > 0;
}

export function valueCryptoHoldings(
  holdings: Record<string, CryptoHolding>,
  prices: Record<string, number | null | undefined>
): CryptoPosition[] {
  return heldCoinSymbols(holdings).map((symbol) => {
    const { coinName, invested, units } = holdings[symbol];
    const price = prices[symbol];
    if (!isUsablePrice(price)) {
      return {
        coinName,
        currency: symbol,
        balance: units,
        currentPrice: 0,
        investedAmount: invested,
        currentValue: 0,
        profitLoss: 0,
        profitLossPercentage: 0,
        isPriceAvailable: false,
      };
    }
    const currentValue = units * price;
    const profitLoss = currentValue - invested;
    return {
      coinName,
      currency: symbol,
      balance: units,
      currentPrice: price,
      investedAmount: invested,
      currentValue,
      profitLoss,
      profitLossPercentage: invested > 0 ? (profitLoss / invested) * PERCENT : 0,
      isPriceAvailable: true,
    };
  });
}

export interface CryptoPortfolioSummary {
  invested: number;
  currentValue: number;
  profitLoss: number;
  profitLossPercentage: number;
  xirr: number | null;
  unpricedSymbols: string[];
}

export function pricedCryptoTransactions(
  transactions: CryptoTransaction[],
  unpricedSymbols: string[]
): CryptoTransaction[] {
  const unpriced = new Set(unpricedSymbols);
  return transactions.filter((tx) => !unpriced.has(cryptoHoldingKey(tx)));
}

export function summariseCryptoPositions(
  positions: CryptoPosition[],
  transactions: CryptoTransaction[],
  asOf: Date = new Date()
): CryptoPortfolioSummary {
  const priced = positions.filter((position) => position.isPriceAvailable);
  const unpricedSymbols = positions
    .filter((position) => !position.isPriceAvailable)
    .map((position) => position.currency);
  const invested = priced.reduce((sum, position) => sum + position.investedAmount, 0);
  const currentValue = priced.reduce((sum, position) => sum + position.currentValue, 0);
  const profitLoss = currentValue - invested;
  return {
    invested,
    currentValue,
    profitLoss,
    profitLossPercentage: invested > 0 ? (profitLoss / invested) * PERCENT : 0,
    xirr: holdingXirrPercent(
      pricedCryptoTransactions(transactions, unpricedSymbols),
      currentValue,
      asOf
    ),
    unpricedSymbols,
  };
}
