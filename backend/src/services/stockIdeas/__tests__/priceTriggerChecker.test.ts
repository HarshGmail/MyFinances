import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import {
  checkPriceTriggers,
  formatInr,
  PriceTriggerDoc,
  triggerAlertPayload,
} from '../priceTriggerChecker';

const store = vi.hoisted(() => ({
  docs: [] as Record<string, unknown>[],
  fetchBatchPrices: vi.fn(),
  sendPush: vi.fn(async () => 1),
}));

vi.mock('../../../database', () => ({
  default: {
    getDb: () => ({
      collection: () => ({
        find: (filter: { status: string }) => ({
          toArray: async () => store.docs.filter((doc) => doc.status === filter.status),
        }),
        updateOne: async (
          filter: Record<string, unknown>,
          update: { $set?: Record<string, unknown>; $inc?: Record<string, number> }
        ) => {
          const doc = store.docs.find(
            (candidate) =>
              String(candidate._id) === String(filter._id) && candidate.status === filter.status
          );
          if (!doc) return { matchedCount: 0, modifiedCount: 0 };
          Object.assign(doc, update.$set ?? {});
          for (const [field, amount] of Object.entries(update.$inc ?? {})) {
            doc[field] = Number(doc[field] ?? 0) + amount;
          }
          return { matchedCount: 1, modifiedCount: 1 };
        },
      }),
    }),
  },
}));

vi.mock('../../stocksService', () => ({
  StocksService: { fetchBatchPrices: store.fetchBatchPrices },
}));

vi.mock('../../pushService', () => ({
  sendPush: store.sendPush,
}));

const MARKET_OPEN = new Date('2026-12-28T05:00:00Z');
const MARKET_TICK_ONE_MINUTE_LATER = new Date('2026-12-28T05:01:00Z');
const MARKET_TICK_TWO_MINUTES_LATER = new Date('2026-12-28T05:02:00Z');
const AFTER_HOURS = new Date('2026-12-28T12:00:00Z');
const AFTER_HOURS_FIFTEEN_LATER = new Date('2026-12-28T12:15:00Z');
const USER_ID = new ObjectId('507f1f77bcf86cd799439011');

function armedTrigger(overrides: Partial<PriceTriggerDoc> = {}): Record<string, unknown> {
  return {
    _id: new ObjectId('507f1f77bcf86cd799439012'),
    userId: USER_ID,
    symbol: 'INFY',
    direction: 'above',
    price: 1640,
    action: 'SELL',
    note: '',
    status: 'armed',
    repeatEveryMinutes: 2,
    maxRepeats: 1,
    repeatCount: 0,
    createdAt: MARKET_OPEN,
    firedAt: null,
    firedPrice: null,
    acknowledgedAt: null,
    lastNotifiedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  store.docs = [];
  store.fetchBatchPrices.mockReset();
  store.sendPush.mockClear();
});

describe('formatInr', () => {
  it('groups Indian digits and keeps paise', () => {
    expect(formatInr(1642)).toBe('1,642');
    expect(formatInr(1234567.5)).toBe('12,34,567.5');
  });
});

describe('triggerAlertPayload', () => {
  it('names the action, stock, price and level in the title', () => {
    const payload = triggerAlertPayload(armedTrigger() as unknown as PriceTriggerDoc, 1642);
    expect(payload.title).toBe('SELL trigger: INFY ₹1,642 (above ₹1,640)');
    expect(payload.urgent).toBe(true);
    expect(payload.requireInteraction).toBe(true);
    expect(payload.actions?.map((action) => action.action)).toEqual(['ack', 'open']);
    expect(payload.ackUrl).toMatch(/\/api\/stocks\/triggers\/507f1f77bcf86cd799439012\/ack$/);
  });
});

describe('checkPriceTriggers', () => {
  it('fires an armed trigger on a cross during market hours and records the price', async () => {
    store.docs = [armedTrigger()];
    store.fetchBatchPrices.mockResolvedValue({ INFY: 1642 });

    await checkPriceTriggers(MARKET_OPEN);

    expect(store.docs[0]).toMatchObject({ status: 'firing', firedPrice: 1642, repeatCount: 0 });
    expect(store.sendPush).toHaveBeenCalledTimes(1);
  });

  it('does not fetch prices for armed triggers outside market hours', async () => {
    store.docs = [armedTrigger()];

    await checkPriceTriggers(AFTER_HOURS);

    expect(store.fetchBatchPrices).not.toHaveBeenCalled();
    expect(store.docs[0].status).toBe('armed');
  });

  it('leaves a trigger armed when the price has not crossed the level', async () => {
    store.docs = [armedTrigger()];
    store.fetchBatchPrices.mockResolvedValue({ INFY: 1600 });

    await checkPriceTriggers(MARKET_OPEN);

    expect(store.docs[0].status).toBe('armed');
    expect(store.sendPush).not.toHaveBeenCalled();
  });

  it('re-sends a firing trigger on its repeat schedule, then stops at maxRepeats', async () => {
    store.docs = [armedTrigger()];
    store.fetchBatchPrices.mockResolvedValue({ INFY: 1642 });
    await checkPriceTriggers(MARKET_OPEN);

    await checkPriceTriggers(MARKET_TICK_ONE_MINUTE_LATER);
    expect(store.sendPush).toHaveBeenCalledTimes(1);

    await checkPriceTriggers(MARKET_TICK_TWO_MINUTES_LATER);
    expect(store.sendPush).toHaveBeenCalledTimes(2);
    expect(store.docs[0].repeatCount).toBe(1);

    await checkPriceTriggers(new Date('2026-12-28T05:30:00Z'));
    expect(store.sendPush).toHaveBeenCalledTimes(2);
  });

  it('keeps re-sending after hours every fifteen minutes until acknowledged', async () => {
    store.docs = [armedTrigger({ maxRepeats: 5 })];
    store.fetchBatchPrices.mockResolvedValue({ INFY: 1642 });
    await checkPriceTriggers(MARKET_OPEN);

    await checkPriceTriggers(AFTER_HOURS);
    expect(store.sendPush).toHaveBeenCalledTimes(2);

    await checkPriceTriggers(new Date('2026-12-28T12:10:00Z'));
    expect(store.sendPush).toHaveBeenCalledTimes(2);

    await checkPriceTriggers(AFTER_HOURS_FIFTEEN_LATER);
    expect(store.sendPush).toHaveBeenCalledTimes(3);

    store.docs[0].status = 'acknowledged';
    await checkPriceTriggers(new Date('2026-12-28T12:45:00Z'));
    expect(store.sendPush).toHaveBeenCalledTimes(3);
  });
});
