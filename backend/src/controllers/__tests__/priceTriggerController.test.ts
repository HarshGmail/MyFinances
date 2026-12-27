import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { ObjectId } from 'mongodb';
import {
  acknowledgePriceTrigger,
  createPriceTrigger,
  updatePriceTrigger,
} from '../priceTriggerController';
import { createTriggerSchema } from '../../schemas/priceTriggers';

const TRIGGER_ID = '507f1f77bcf86cd799439012';

const store = vi.hoisted(() => ({
  findOne: vi.fn(async () => null as unknown),
  insertOne: vi.fn(async () => ({ insertedId: new ObjectId('507f1f77bcf86cd799439012') })),
  updateOne: vi.fn(async () => ({ matchedCount: 1, modifiedCount: 1 })),
}));

vi.mock('../../database', () => ({
  default: {
    getDb: () => ({
      collection: () => store,
    }),
  },
}));

vi.mock('../../services/stocksService', () => ({
  StocksService: { fetchBatchPrices: vi.fn(async () => ({})) },
}));

vi.mock('../../utils/jwtHelpers', () => ({
  getUserFromRequest: () => ({ userId: '507f1f77bcf86cd799439011', email: 'a@b.c', name: 'A' }),
}));

function fakeResponse() {
  return {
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
}

function requestWith(body: unknown = {}, params: Record<string, string> = {}): Request {
  return { body, params, query: {} } as unknown as Request;
}

beforeEach(() => {
  store.findOne.mockReset().mockResolvedValue(null);
  store.insertOne.mockClear();
  store.updateOne.mockClear();
});

describe('createTriggerSchema', () => {
  it('applies the default repeat settings and action', () => {
    const parsed = createTriggerSchema.parse({
      symbol: 'infy.NS',
      direction: 'above',
      price: 1640,
    });
    expect(parsed).toMatchObject({
      symbol: 'INFY',
      action: 'ALERT',
      note: '',
      repeatEveryMinutes: 2,
      maxRepeats: 30,
    });
  });

  it('rejects an unknown direction and a non-positive price', () => {
    expect(
      createTriggerSchema.safeParse({ symbol: 'INFY', direction: 'up', price: 1640 }).success
    ).toBe(false);
    expect(
      createTriggerSchema.safeParse({ symbol: 'INFY', direction: 'above', price: 0 }).success
    ).toBe(false);
  });
});

describe('createPriceTrigger', () => {
  it('answers 400 for an invalid direction', async () => {
    const res = fakeResponse();
    await createPriceTrigger(
      requestWith({ symbol: 'INFY', direction: 'sideways', price: 1640 }),
      res as unknown as Response
    );
    expect(res.statusCode).toBe(400);
    expect(store.insertOne).not.toHaveBeenCalled();
  });

  it('stores an armed trigger with zero repeats', async () => {
    const res = fakeResponse();
    await createPriceTrigger(
      requestWith({ symbol: 'INFY', direction: 'above', price: 1640, action: 'SELL' }),
      res as unknown as Response
    );
    expect(res.statusCode).toBe(201);
    expect(store.insertOne).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'armed', repeatCount: 0, action: 'SELL' })
    );
  });
});

describe('updatePriceTrigger', () => {
  it('refuses to edit a trigger that has already fired', async () => {
    store.findOne.mockResolvedValue({
      _id: new ObjectId(TRIGGER_ID),
      status: 'firing',
      price: 1640,
    });
    const res = fakeResponse();
    await updatePriceTrigger(
      requestWith({ price: 1650 }, { id: TRIGGER_ID }),
      res as unknown as Response
    );
    expect(res.statusCode).toBe(409);
    expect(store.updateOne).not.toHaveBeenCalled();
  });
});

describe('acknowledgePriceTrigger', () => {
  it('moves a firing trigger to acknowledged', async () => {
    store.findOne.mockResolvedValue({ _id: new ObjectId(TRIGGER_ID), status: 'firing' });
    const res = fakeResponse();
    await acknowledgePriceTrigger(requestWith({}, { id: TRIGGER_ID }), res as unknown as Response);
    expect(res.statusCode).toBe(200);
    expect(store.updateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: { status: 'acknowledged', acknowledgedAt: expect.any(Date) },
    });
  });

  it('answers 409 for an armed trigger that has not fired', async () => {
    store.findOne.mockResolvedValue({ _id: new ObjectId(TRIGGER_ID), status: 'armed' });
    const res = fakeResponse();
    await acknowledgePriceTrigger(requestWith({}, { id: TRIGGER_ID }), res as unknown as Response);
    expect(res.statusCode).toBe(409);
  });

  it('answers 400 for a malformed id', async () => {
    const res = fakeResponse();
    await acknowledgePriceTrigger(requestWith({}, { id: 'not-an-id' }), res as unknown as Response);
    expect(res.statusCode).toBe(400);
  });
});
