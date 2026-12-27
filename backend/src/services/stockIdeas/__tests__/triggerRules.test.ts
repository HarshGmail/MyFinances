import { describe, expect, it } from 'vitest';
import {
  AFTER_HOURS_REPEAT_MINUTES,
  hasCrossed,
  isRepeatDue,
  RepeatState,
  repeatIntervalMinutes,
} from '../triggerRules';

const FIRED_AT = new Date('2026-12-28T05:00:00Z');

function firingState(overrides: Partial<RepeatState> = {}): RepeatState {
  return {
    status: 'firing',
    repeatEveryMinutes: 2,
    maxRepeats: 3,
    repeatCount: 0,
    lastNotifiedAt: FIRED_AT,
    ...overrides,
  };
}

function minutesAfter(minutes: number): Date {
  return new Date(FIRED_AT.getTime() + minutes * 60 * 1000);
}

describe('hasCrossed', () => {
  it('fires an above trigger at or over the level', () => {
    expect(hasCrossed('above', 1640, 1640)).toBe(true);
    expect(hasCrossed('above', 1640, 1642)).toBe(true);
    expect(hasCrossed('above', 1640, 1639.99)).toBe(false);
  });

  it('fires a below trigger at or under the level', () => {
    expect(hasCrossed('below', 1430, 1430)).toBe(true);
    expect(hasCrossed('below', 1430, 1425)).toBe(true);
    expect(hasCrossed('below', 1430, 1431)).toBe(false);
  });
});

describe('repeatIntervalMinutes', () => {
  it('uses the trigger interval during market hours', () => {
    expect(repeatIntervalMinutes(2, true)).toBe(2);
  });

  it('stretches short intervals to fifteen minutes after hours', () => {
    expect(repeatIntervalMinutes(2, false)).toBe(AFTER_HOURS_REPEAT_MINUTES);
    expect(repeatIntervalMinutes(20, false)).toBe(20);
  });
});

describe('isRepeatDue', () => {
  it('is due once the market-hours interval has passed', () => {
    expect(isRepeatDue(firingState(), minutesAfter(1), true)).toBe(false);
    expect(isRepeatDue(firingState(), minutesAfter(2), true)).toBe(true);
  });

  it('waits fifteen minutes after hours even for a two-minute trigger', () => {
    expect(isRepeatDue(firingState(), minutesAfter(10), false)).toBe(false);
    expect(isRepeatDue(firingState(), minutesAfter(15), false)).toBe(true);
  });

  it('stops once maxRepeats is reached', () => {
    expect(isRepeatDue(firingState({ repeatCount: 3 }), minutesAfter(30), true)).toBe(false);
    expect(isRepeatDue(firingState({ repeatCount: 2 }), minutesAfter(30), true)).toBe(true);
  });

  it('never repeats an armed, acknowledged or cancelled trigger', () => {
    for (const status of ['armed', 'acknowledged', 'cancelled'] as const) {
      expect(isRepeatDue(firingState({ status }), minutesAfter(30), true)).toBe(false);
    }
  });

  it('does not repeat a firing trigger that has no notification time yet', () => {
    expect(isRepeatDue(firingState({ lastNotifiedAt: null }), minutesAfter(30), true)).toBe(false);
  });
});
