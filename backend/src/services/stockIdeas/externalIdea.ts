import { ObjectId } from 'mongodb';
import database from '../../database';
import { SubmitIdeaInput } from '../../schemas/stockIdeas';
import { StocksService } from '../stocksService';
import { horizonEndsOn } from './ideaHorizon';
import { istDateString } from './nseClock';
import { EXTERNAL_SOURCE, StockIdeaDoc } from './types';

const IDEAS_COLLECTION = 'stockIdeas';

export class UnresolvedSymbolError extends Error {
  constructor(symbol: string) {
    super(`Could not find a live price for ${symbol} on NSE`);
    this.name = 'UnresolvedSymbolError';
  }
}

async function resolveLivePrice(symbol: string): Promise<number> {
  const prices = await StocksService.fetchCurrentPrices([symbol]);
  const price = prices[symbol];
  if (price === null || price === undefined || price <= 0) {
    throw new UnresolvedSymbolError(symbol);
  }
  return price;
}

async function resolveCompanyName(symbol: string): Promise<string> {
  const profile = await StocksService.fetchFundamentalsProfile(symbol);
  return profile?.name ?? symbol;
}

export function buildExternalIdea(
  userId: ObjectId,
  input: SubmitIdeaInput,
  name: string,
  priceAtIssue: number,
  issuedAt: Date
): Omit<StockIdeaDoc, '_id'> {
  const issuedOn = istDateString(issuedAt);
  return {
    userId,
    runId: null,
    symbol: input.symbol,
    name,
    style: input.style,
    action: input.action,
    entryLow: input.entryLow,
    entryHigh: input.entryHigh,
    target: input.target,
    stop: input.stop,
    horizon: input.horizon,
    confidence: input.confidence,
    thesis: input.thesis,
    risks: input.risks,
    news: [],
    source: EXTERNAL_SOURCE,
    sourceModel: input.sourceModel,
    issuedAt,
    issuedOn,
    horizonEndsOn: horizonEndsOn(input.style, issuedOn),
    priceAtIssue,
    status: 'open',
    closedAt: null,
    closePrice: null,
    takenTransactionIds: [],
    attributedCostInr: 0,
  };
}

export async function submitExternalIdea(
  userId: ObjectId,
  input: SubmitIdeaInput,
  issuedAt: Date = new Date()
): Promise<Omit<StockIdeaDoc, '_id'> & { _id: ObjectId }> {
  const priceAtIssue = await resolveLivePrice(input.symbol);
  const name = await resolveCompanyName(input.symbol);
  const idea = buildExternalIdea(userId, input, name, priceAtIssue, issuedAt);
  const collection = database.getDb().collection(IDEAS_COLLECTION);
  await collection.updateMany(
    { userId, symbol: idea.symbol, style: idea.style, status: 'open', source: EXTERNAL_SOURCE },
    { $set: { status: 'replaced', closedAt: issuedAt } }
  );
  const result = await collection.insertOne({ ...idea });
  return { ...idea, _id: result.insertedId };
}
