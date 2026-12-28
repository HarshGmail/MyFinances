import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ObjectId } from 'mongodb';
import { submitIdeaSchema } from '../../../schemas/stockIdeas';
import { submitExternalIdea, UnresolvedSymbolError } from '../externalIdea';
import { storeAssessment } from '../ideaRunner';
import { evaluateOpenIdeas } from '../ideaTracker';

type Doc = Record<string, unknown>;

const store = vi.hoisted(() => ({
  ideas: [] as Record<string, unknown>[],
  fetchCurrentPrices: vi.fn(),
  fetchFundamentalsProfile: vi.fn(),
  fetchDailyBars: vi.fn(),
}));

function matchesCondition(actual: unknown, condition: unknown): boolean {
  if (condition !== null && typeof condition === 'object' && '$ne' in condition) {
    return String(actual) !== String((condition as { $ne: unknown }).$ne);
  }
  return String(actual) === String(condition);
}

function matchesFilter(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([field, condition]) =>
    matchesCondition(doc[field], condition)
  );
}

vi.mock('../../../database', () => ({
  default: {
    getDb: () => ({
      collection: () => ({
        updateMany: async (filter: Doc, update: { $set: Doc }) => {
          const matched = store.ideas.filter((doc) => matchesFilter(doc, filter));
          matched.forEach((doc) => Object.assign(doc, update.$set));
          return { modifiedCount: matched.length };
        },
        updateOne: async (filter: Doc, update: { $set: Doc }) => {
          const doc = store.ideas.find((candidate) => matchesFilter(candidate, filter));
          if (doc) Object.assign(doc, update.$set);
          return { matchedCount: doc ? 1 : 0 };
        },
        insertOne: async (doc: Doc) => {
          const _id = new ObjectId();
          store.ideas.push({ ...doc, _id });
          return { insertedId: _id };
        },
        insertMany: async (docs: Doc[]) => {
          docs.forEach((doc) => store.ideas.push({ ...doc, _id: new ObjectId() }));
          return { insertedCount: docs.length };
        },
        find: (filter: Doc) => ({
          toArray: async () => store.ideas.filter((doc) => matchesFilter(doc, filter)),
        }),
      }),
    }),
  },
}));

vi.mock('../../stocksService', () => ({
  StocksService: {
    fetchCurrentPrices: store.fetchCurrentPrices,
    fetchFundamentalsProfile: store.fetchFundamentalsProfile,
    fetchDailyBars: store.fetchDailyBars,
  },
}));

vi.mock('../../pushService', () => ({ sendPush: vi.fn(async () => 0) }));

const USER_ID = new ObjectId('507f1f77bcf86cd799439011');
const OTHER_USER_ID = new ObjectId('507f1f77bcf86cd799439012');
const ISSUED_AT = new Date('2026-12-28T05:00:00Z');

const validSubmission = {
  symbol: 'infy.ns',
  style: 'swing',
  action: 'BUY',
  entryLow: 1500,
  entryHigh: 1520,
  target: 1640,
  stop: 1460,
  horizon: '4 to 6 weeks',
  confidence: 'medium',
  thesis: ['Order book is growing'],
  risks: ['Weak global demand'],
  sourceModel: ' claude-opus-5-5 ',
};

function parsedSubmission(overrides: Doc = {}) {
  return submitIdeaSchema.parse({ ...validSubmission, ...overrides });
}

function openIdea(overrides: Doc): Doc {
  return {
    _id: new ObjectId(),
    userId: USER_ID,
    symbol: 'INFY',
    style: 'swing',
    status: 'open',
    closedAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  store.ideas.length = 0;
  store.fetchCurrentPrices.mockReset().mockResolvedValue({ INFY: 1510 });
  store.fetchFundamentalsProfile.mockReset().mockResolvedValue({ name: 'Infosys Limited' });
  store.fetchDailyBars.mockReset();
});

describe('submitIdeaSchema', () => {
  it('normalises the symbol and trims the source model', () => {
    const parsed = parsedSubmission();
    expect(parsed.symbol).toBe('INFY');
    expect(parsed.sourceModel).toBe('claude-opus-5-5');
  });

  it.each([
    ['a missing source model', { sourceModel: undefined }],
    ['a blank source model', { sourceModel: '   ' }],
    ['a source model over 60 characters', { sourceModel: 'm'.repeat(61) }],
    ['an unknown style', { style: 'intraday' }],
    ['an entry range that is upside down', { entryLow: 1530, entryHigh: 1520 }],
    ['a non-positive target', { target: 0 }],
    ['a buy whose target is below the entry', { target: 1500 }],
    ['a buy whose stop is above the entry', { stop: 1510 }],
    ['no thesis', { thesis: [] }],
    ['more than six thesis bullets', { thesis: Array(7).fill('point') }],
    ['more than six risks', { risks: Array(7).fill('risk') }],
    ['a thesis bullet over 300 characters', { thesis: ['t'.repeat(301)] }],
    ['a ticker with an exchange-style symbol', { symbol: 'INFY/NSE' }],
  ])('rejects %s', (_label, overrides) => {
    expect(submitIdeaSchema.safeParse({ ...validSubmission, ...overrides }).success).toBe(false);
  });

  it('accepts a missing stop only as an explicit null', () => {
    expect(submitIdeaSchema.safeParse({ ...validSubmission, stop: null }).success).toBe(true);
    expect(submitIdeaSchema.safeParse({ ...validSubmission, stop: undefined }).success).toBe(false);
  });

  it('allows a sell idea with a stop above the entry', () => {
    const parsed = submitIdeaSchema.safeParse({
      ...validSubmission,
      action: 'SELL',
      target: 1400,
      stop: 1600,
    });
    expect(parsed.success).toBe(true);
  });
});

describe('submitExternalIdea', () => {
  it('stores an open external idea with the live price, no run and no cost', async () => {
    const idea = await submitExternalIdea(USER_ID, parsedSubmission(), ISSUED_AT);

    expect(idea).toMatchObject({
      symbol: 'INFY',
      name: 'Infosys Limited',
      source: 'external',
      sourceModel: 'claude-opus-5-5',
      runId: null,
      priceAtIssue: 1510,
      status: 'open',
      attributedCostInr: 0,
      issuedOn: '2026-12-28',
      horizonEndsOn: '2027-02-22',
      takenTransactionIds: [],
    });
    expect(store.ideas).toHaveLength(1);
  });

  it('uses the long-term horizon for long-term ideas', async () => {
    const idea = await submitExternalIdea(
      USER_ID,
      parsedSubmission({ style: 'longTerm' }),
      ISSUED_AT
    );
    expect(idea.horizonEndsOn).toBe('2028-12-28');
  });

  it('rejects a symbol that has no live price', async () => {
    store.fetchCurrentPrices.mockResolvedValue({ INFY: null });
    await expect(submitExternalIdea(USER_ID, parsedSubmission(), ISSUED_AT)).rejects.toBeInstanceOf(
      UnresolvedSymbolError
    );
    expect(store.ideas).toHaveLength(0);
  });

  it('replaces only open external ideas for the same user, symbol and style', async () => {
    const previousExternal = openIdea({ source: 'external', sourceModel: 'older-model' });
    const aiIdea = openIdea({ source: 'ai' });
    const levelsIdea = openIdea({ source: 'levels' });
    const otherStyle = openIdea({ source: 'external', style: 'longTerm' });
    const otherSymbol = openIdea({ source: 'external', symbol: 'TCS' });
    const otherUser = openIdea({ source: 'external', userId: OTHER_USER_ID });
    const closedExternal = openIdea({ source: 'external', status: 'target_hit' });
    store.ideas.push(
      previousExternal,
      aiIdea,
      levelsIdea,
      otherStyle,
      otherSymbol,
      otherUser,
      closedExternal
    );

    await submitExternalIdea(USER_ID, parsedSubmission(), ISSUED_AT);

    expect(previousExternal.status).toBe('replaced');
    expect(previousExternal.closedAt).toEqual(ISSUED_AT);
    expect(aiIdea.status).toBe('open');
    expect(levelsIdea.status).toBe('open');
    expect(otherStyle.status).toBe('open');
    expect(otherSymbol.status).toBe('open');
    expect(otherUser.status).toBe('open');
    expect(closedExternal.status).toBe('target_hit');
    expect(
      store.ideas.filter((idea) => idea.status === 'open' && idea.source === 'external')
    ).toHaveLength(4);
  });
});

describe('daily idea run', () => {
  const assessment = {
    ideas: [],
    settledStyles: ['swing' as const, 'longTerm' as const],
    rejected: [],
    usage: { inputTokens: 0, outputTokens: 0 },
    schemaError: null,
  };

  it('replaces its own open ideas but leaves open external ideas alone', async () => {
    const externalIdea = openIdea({ source: 'external', sourceModel: 'claude-opus-5-5' });
    const previousAi = openIdea({ source: 'ai' });
    const previousLevels = openIdea({ source: 'levels', style: 'longTerm' });
    store.ideas.push(externalIdea, previousAi, previousLevels);

    await storeAssessment(USER_ID, new ObjectId(), 'INFY', 'Infosys', assessment, ISSUED_AT);

    expect(externalIdea.status).toBe('open');
    expect(externalIdea.closedAt).toBeNull();
    expect(previousAi.status).toBe('replaced');
    expect(previousLevels.status).toBe('replaced');
  });
});

describe('outcome evaluation', () => {
  it('closes an external idea when its target is reached', async () => {
    const external = openIdea({
      source: 'external',
      sourceModel: 'claude-opus-5-5',
      action: 'BUY',
      entryLow: 1500,
      entryHigh: 1520,
      target: 1640,
      stop: 1460,
      priceAtIssue: 1510,
      issuedOn: '2026-12-28',
      horizonEndsOn: '2027-02-22',
    });
    store.ideas.push(external);
    store.fetchDailyBars.mockResolvedValue([
      { date: '2026-12-29', open: 1505, high: 1530, low: 1495, close: 1520 },
      { date: '2026-12-30', open: 1520, high: 1650, low: 1515, close: 1640 },
    ]);

    const report = await evaluateOpenIdeas(new Date('2026-12-31T05:00:00Z'));

    expect(report.closed).toBe(1);
    expect(external).toMatchObject({ status: 'target_hit', closePrice: 1640 });
  });
});
