export type TriggerDirection = 'above' | 'below';
export type TriggerStatus = 'armed' | 'firing' | 'acknowledged' | 'cancelled';

export interface RepeatState {
  status: TriggerStatus;
  repeatEveryMinutes: number;
  maxRepeats: number;
  repeatCount: number;
  lastNotifiedAt: Date | null;
}

export const AFTER_HOURS_REPEAT_MINUTES = 15;
const MS_PER_MINUTE = 60 * 1000;

export function hasCrossed(direction: TriggerDirection, level: number, price: number): boolean {
  return direction === 'above' ? price >= level : price <= level;
}

export function repeatIntervalMinutes(repeatEveryMinutes: number, marketOpen: boolean): number {
  return marketOpen ? repeatEveryMinutes : Math.max(repeatEveryMinutes, AFTER_HOURS_REPEAT_MINUTES);
}

export function isRepeatDue(state: RepeatState, now: Date, marketOpen: boolean): boolean {
  if (state.status !== 'firing' || state.lastNotifiedAt === null) return false;
  if (state.repeatCount >= state.maxRepeats) return false;
  const elapsedMs = now.getTime() - state.lastNotifiedAt.getTime();
  return elapsedMs >= repeatIntervalMinutes(state.repeatEveryMinutes, marketOpen) * MS_PER_MINUTE;
}
