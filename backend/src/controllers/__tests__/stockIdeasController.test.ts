import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { ObjectId } from 'mongodb';
import {
  linkIdeaTransaction,
  refreshStockIdeas,
  saveStockWatchlist,
  submitStockIdea,
} from '../stockIdeasController';

const IDEA_ID = '507f1f77bcf86cd799439012';
const TRANSACTION_ID = '507f1f77bcf86cd799439013';

const store = vi.hoisted(() => {
  const createCollection = () => ({
    findOne: vi.fn(async () => null),
    updateOne: vi.fn(async () => ({ matchedCount: 1 })),
    insertOne: vi.fn(async () => ({ insertedId: new ObjectId('507f1f77bcf86cd799439099') })),
    updateMany: vi.fn(async () => ({ modifiedCount: 0 })),
    countDocuments: vi.fn(async () => 0),
    find: vi.fn(),
    distinct: vi.fn(async () => []),
  });
  return {
    collections: {} as Record<string, ReturnType<typeof createCollection>>,
    createCollection,
  };
});

vi.mock('../../database', () => ({
  default: {
    getDb: () => ({
      collection: (name: string) => {
        if (!store.collections[name]) store.collections[name] = store.createCollection();
        return store.collections[name];
      },
    }),
  },
}));

vi.mock('../../utils/jwtHelpers', () => ({
  getUserFromRequest: () => ({ userId: '507f1f77bcf86cd799439011', email: 'a@b.c', name: 'A' }),
}));

const stocksServiceMocks = vi.hoisted(() => ({
  fetchCurrentPrices: vi.fn(async (): Promise<Record<string, number | null>> => ({})),
  fetchFundamentalsProfile: vi.fn(async () => ({ name: 'Infosys Limited' })),
}));

vi.mock('../../services/stocksService', () => ({ StocksService: stocksServiceMocks }));

const runnerMocks = vi.hoisted(() => ({
  hasActiveRun: vi.fn(async () => false),
  startIdeaRun: vi.fn(async () => new ObjectId('507f1f77bcf86cd799439099')),
  executeIdeaRun: vi.fn(async () => undefined),
}));

vi.mock('../../services/stockIdeas/ideaRunner', () => runnerMocks);

function fakeResponse() {
  const response = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return response;
}

function requestWith(body: unknown = {}, params: Record<string, string> = {}): Request {
  return { body, params, query: {} } as unknown as Request;
}

beforeEach(() => {
  for (const key of Object.keys(store.collections)) delete store.collections[key];
  runnerMocks.hasActiveRun.mockReset().mockResolvedValue(false);
  runnerMocks.startIdeaRun.mockClear();
  runnerMocks.executeIdeaRun.mockClear();
  stocksServiceMocks.fetchCurrentPrices.mockReset().mockResolvedValue({});
});

describe('saveStockWatchlist', () => {
  it('rejects a symbol that is not a string', async () => {
    const res = fakeResponse();
    await saveStockWatchlist(requestWith({ symbols: [{ $ne: null }] }), res as unknown as Response);
    expect(res.statusCode).toBe(400);
  });

  it('normalises tickers, drops duplicates and keeps the original added date', async () => {
    const addedAt = new Date('2026-01-01T00:00:00Z');
    const watchlist = store.createCollection();
    watchlist.findOne.mockResolvedValue({ symbols: [{ symbol: 'INFY', addedAt }] } as never);
    store.collections.stockWatchlists = watchlist;

    const res = fakeResponse();
    await saveStockWatchlist(
      requestWith({ symbols: ['infy.NS', 'TCS', ' tcs '] }),
      res as unknown as Response
    );

    expect(res.statusCode).toBe(200);
    const [, update] = watchlist.updateOne.mock.calls[0] as unknown as [
      unknown,
      { $set: { symbols: { symbol: string; addedAt: Date }[] } },
    ];
    expect(update.$set.symbols.map((entry) => entry.symbol)).toEqual(['INFY', 'TCS']);
    expect(update.$set.symbols[0].addedAt).toEqual(addedAt);
  });
});

describe('linkIdeaTransaction', () => {
  it('refuses a transaction recorded for a different stock', async () => {
    const ideas = store.createCollection();
    ideas.findOne.mockResolvedValue({ _id: new ObjectId(IDEA_ID), symbol: 'INFY' } as never);
    store.collections.stockIdeas = ideas;
    const stocks = store.createCollection();
    stocks.findOne.mockResolvedValue({
      _id: new ObjectId(TRANSACTION_ID),
      stockName: 'TCS',
    } as never);
    store.collections.stocks = stocks;

    const res = fakeResponse();
    await linkIdeaTransaction(
      requestWith({ transactionId: TRANSACTION_ID }, { id: IDEA_ID }),
      res as unknown as Response
    );

    expect(res.statusCode).toBe(422);
    expect(ideas.updateOne).not.toHaveBeenCalled();
  });

  it('adds the transaction id to the idea when the stock matches', async () => {
    const ideas = store.createCollection();
    ideas.findOne.mockResolvedValue({ _id: new ObjectId(IDEA_ID), symbol: 'INFY' } as never);
    store.collections.stockIdeas = ideas;
    const stocks = store.createCollection();
    stocks.findOne.mockResolvedValue({
      _id: new ObjectId(TRANSACTION_ID),
      stockName: 'INFY',
    } as never);
    store.collections.stocks = stocks;

    const res = fakeResponse();
    await linkIdeaTransaction(
      requestWith({ transactionId: TRANSACTION_ID }, { id: IDEA_ID }),
      res as unknown as Response
    );

    expect(res.statusCode).toBe(200);
    expect(ideas.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $addToSet: { takenTransactionIds: TRANSACTION_ID },
    });
  });
});

describe('refreshStockIdeas', () => {
  it('returns 409 while a run for the user is already in progress', async () => {
    runnerMocks.hasActiveRun.mockResolvedValue(true);
    const res = fakeResponse();
    await refreshStockIdeas(requestWith(), res as unknown as Response);
    expect(res.statusCode).toBe(409);
    expect(runnerMocks.startIdeaRun).not.toHaveBeenCalled();
  });

  it('starts a manual run and answers 202 with the remaining refreshes', async () => {
    const res = fakeResponse();
    await refreshStockIdeas(requestWith(), res as unknown as Response);
    expect(res.statusCode).toBe(202);
    expect(runnerMocks.startIdeaRun).toHaveBeenCalledWith(expect.any(ObjectId), 'manual');
    expect(runnerMocks.executeIdeaRun).toHaveBeenCalledTimes(1);
    expect(res.body).toMatchObject({ success: true, data: { status: 'running' } });
  });
});

describe('submitStockIdea', () => {
  const submission = {
    symbol: 'infy',
    style: 'swing',
    action: 'BUY',
    entryLow: 1500,
    entryHigh: 1520,
    target: 1640,
    stop: 1460,
    horizon: '4 to 6 weeks',
    confidence: 'medium',
    thesis: ['Order book is growing'],
    risks: [],
    sourceModel: 'claude-opus-5-5',
  };

  it('answers 400 with the validation issues for an incomplete idea', async () => {
    const res = fakeResponse();
    await submitStockIdea(
      requestWith({ ...submission, sourceModel: undefined }),
      res as unknown as Response
    );
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ success: false, message: 'Invalid idea' });
  });

  it('answers 400 when the symbol does not resolve to a live price', async () => {
    const res = fakeResponse();
    await submitStockIdea(requestWith(submission), res as unknown as Response);
    expect(res.statusCode).toBe(400);
    expect(store.collections.stockIdeas).toBeUndefined();
  });

  it('stores the idea and answers 201 with its view', async () => {
    stocksServiceMocks.fetchCurrentPrices.mockResolvedValue({ INFY: 1510 });
    const res = fakeResponse();
    await submitStockIdea(requestWith(submission), res as unknown as Response);
    expect(res.statusCode).toBe(201);
    expect(res.body).toMatchObject({
      success: true,
      data: { symbol: 'INFY', source: 'external', sourceModel: 'claude-opus-5-5', status: 'open' },
    });
    expect(store.collections.stockIdeas.insertOne).toHaveBeenCalledTimes(1);
  });
});
