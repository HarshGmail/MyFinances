import { ObjectId } from 'mongodb';
import database from '../../database';
import { averageCostBefore, PositionTransaction } from './ideaAccountability';

export interface HoldingPosition {
  shares: number;
  averageCost: number;
}

const FAR_FUTURE = new Date(8.64e15);

export function toPositionTransaction(doc: {
  _id: ObjectId;
  stockName: string;
  type: 'credit' | 'debit';
  date: Date | string;
  numOfShares: number;
  amount: number;
}): PositionTransaction {
  return {
    id: doc._id.toString(),
    stockName: doc.stockName,
    type: doc.type,
    date: new Date(doc.date),
    numOfShares: doc.numOfShares,
    amount: doc.amount,
  };
}

export async function loadStockTransactions(userId: ObjectId): Promise<PositionTransaction[]> {
  const docs = await database.getDb().collection('stocks').find({ userId }).toArray();
  return docs.map((doc) =>
    toPositionTransaction(
      doc as unknown as {
        _id: ObjectId;
        stockName: string;
        type: 'credit' | 'debit';
        date: Date;
        numOfShares: number;
        amount: number;
      }
    )
  );
}

export function currentHoldings(transactions: PositionTransaction[]): Map<string, HoldingPosition> {
  const symbols = [...new Set(transactions.map((tx) => tx.stockName))];
  const holdings = new Map<string, HoldingPosition>();
  for (const symbol of symbols) {
    const symbolTransactions = transactions.filter((tx) => tx.stockName === symbol);
    const position = averageCostBefore(symbolTransactions, FAR_FUTURE);
    if (position.shares > 0) holdings.set(symbol, position);
  }
  return holdings;
}

export function buildUniverse(
  holdingSymbols: string[],
  watchlistSymbols: string[],
  maxStocks: number
): string[] {
  return [...new Set([...holdingSymbols, ...watchlistSymbols])].slice(0, maxStocks);
}

export async function loadWatchlistSymbols(userId: ObjectId): Promise<string[]> {
  const doc = await database.getDb().collection('stockWatchlists').findOne({ userId });
  const entries = (doc?.symbols ?? []) as { symbol: string }[];
  return entries.map((entry) => entry.symbol);
}
