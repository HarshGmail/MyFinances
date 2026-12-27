import { describe, expect, it } from 'vitest';
import { AiIdea, checkAiIdea, recordIdeasOutputSchema, validateAiOutput } from '../ideaValidation';

const SWING_POOL = [1480, 1510, 1430, 1640, 1690, 1500, 1450];
const LONG_TERM_POOL = [1530, 1800, 1500, 1620];

function idea(overrides: Partial<AiIdea> = {}): AiIdea {
  return {
    action: 'BUY',
    entryLow: 1480,
    entryHigh: 1510,
    target: 1640,
    stop: 1430,
    horizon: '3 to 6 weeks',
    confidence: 'medium',
    thesis: ['Pullback to support'],
    risks: ['Sector weakness'],
    newsUsed: [0],
    ...overrides,
  };
}

describe('checkAiIdea', () => {
  it('accepts a BUY whose levels sit on the computed candidates', () => {
    expect(checkAiIdea(idea(), 'swing', SWING_POOL, 2)).toEqual({ ok: true });
  });

  it('accepts a value between computed levels', () => {
    expect(checkAiIdea(idea({ entryLow: 1495, entryHigh: 1505 }), 'swing', SWING_POOL, 1).ok).toBe(
      true
    );
  });

  it('rejects a target that was never computed', () => {
    const result = checkAiIdea(idea({ target: 2100 }), 'swing', SWING_POOL, 1);
    expect(result).toEqual({
      ok: false,
      reason: 'a level is outside the computed candidate levels',
    });
  });

  it('rejects a BUY whose entry is not below target', () => {
    expect(checkAiIdea(idea({ target: 1505, entryHigh: 1510 }), 'swing', SWING_POOL, 1)).toEqual({
      ok: false,
      reason: 'entry is not below target',
    });
  });

  it('rejects a BUY whose stop is not below entry', () => {
    expect(checkAiIdea(idea({ stop: 1490 }), 'swing', SWING_POOL, 1)).toEqual({
      ok: false,
      reason: 'stop is not below entry',
    });
  });

  it('rejects a swing idea without a stop', () => {
    expect(checkAiIdea(idea({ stop: null }), 'swing', SWING_POOL, 1)).toEqual({
      ok: false,
      reason: 'swing idea has no stop',
    });
  });

  it('accepts a long-term idea without a stop', () => {
    expect(
      checkAiIdea(
        idea({ entryLow: 1500, entryHigh: 1530, target: 1800, stop: null }),
        'longTerm',
        LONG_TERM_POOL,
        1
      )
    ).toEqual({ ok: true });
  });

  it('rejects an idea with no computed levels for its style', () => {
    expect(checkAiIdea(idea(), 'longTerm', [], 1)).toEqual({
      ok: false,
      reason: 'no computed levels for this style',
    });
  });

  it('rejects a reference to a headline that does not exist', () => {
    expect(checkAiIdea(idea({ newsUsed: [3] }), 'swing', SWING_POOL, 2)).toEqual({
      ok: false,
      reason: 'refers to a headline that does not exist',
    });
  });
});

describe('validateAiOutput', () => {
  it('keeps the valid style and reports the invalid one', () => {
    const result = validateAiOutput(
      { swing: idea({ target: 9999 }), longTerm: null },
      { swing: SWING_POOL, longTerm: LONG_TERM_POOL },
      2
    );
    expect(result.accepted.swing).toBeUndefined();
    expect(result.accepted.longTerm).toBeUndefined();
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]).toMatchObject({ style: 'swing', action: 'BUY' });
  });

  it('accepts a valid swing idea and drops the null long-term one', () => {
    const result = validateAiOutput(
      { swing: idea(), longTerm: null },
      { swing: SWING_POOL, longTerm: LONG_TERM_POOL },
      2
    );
    expect(result.accepted.swing).toBeDefined();
    expect(result.rejected).toEqual([]);
  });
});

describe('recordIdeasOutputSchema', () => {
  it('rejects an unknown action', () => {
    const parsed = recordIdeasOutputSchema.safeParse({
      swing: { ...idea(), action: 'MOON' },
      longTerm: null,
    });
    expect(parsed.success).toBe(false);
  });

  it('rejects more thesis bullets than allowed', () => {
    const parsed = recordIdeasOutputSchema.safeParse({
      swing: idea({ thesis: ['a', 'b', 'c', 'd', 'e'] }),
      longTerm: null,
    });
    expect(parsed.success).toBe(false);
  });
});
