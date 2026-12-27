const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const NSE_OPEN_MINUTE = 9 * 60 + 15;
const NSE_CLOSE_MINUTE = 15 * 60 + 30;
const SATURDAY = 6;
const SUNDAY = 0;

interface IstWallClock {
  date: string;
  weekday: number;
  minuteOfDay: number;
}

function istWallClock(now: Date): IstWallClock {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    date: shifted.toISOString().slice(0, 10),
    weekday: shifted.getUTCDay(),
    minuteOfDay: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

function isWeekendDay(weekday: number): boolean {
  return weekday === SATURDAY || weekday === SUNDAY;
}

export function istDateString(now: Date): string {
  return istWallClock(now).date;
}

export function istMonthStart(now: Date): Date {
  const [year, month] = istWallClock(now).date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1) - IST_OFFSET_MS);
}

export function isNseSessionOpen(now: Date): boolean {
  const { weekday, minuteOfDay } = istWallClock(now);
  return !isWeekendDay(weekday) && minuteOfDay >= NSE_OPEN_MINUTE && minuteOfDay < NSE_CLOSE_MINUTE;
}

export function nextWeekdayRunAt(now: Date, hour: number, minute: number): Date {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  let candidateUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    hour,
    minute
  );
  while (
    candidateUtc - IST_OFFSET_MS <= now.getTime() ||
    isWeekendDay(new Date(candidateUtc).getUTCDay())
  ) {
    candidateUtc += DAY_MS;
  }
  return new Date(candidateUtc - IST_OFFSET_MS);
}

function daysInMonth(year: number, zeroBasedMonth: number): number {
  return new Date(Date.UTC(year, zeroBasedMonth + 1, 0)).getUTCDate();
}

export function shiftIstDate(date: string, shift: { days?: number; months?: number }): string {
  const [year, month, day] = date.split('-').map(Number);
  const targetMonth = month - 1 + (shift.months ?? 0);
  const targetYear = year + Math.floor(targetMonth / 12);
  const normalisedMonth = ((targetMonth % 12) + 12) % 12;
  const clampedDay = Math.min(day, daysInMonth(targetYear, normalisedMonth));
  const shifted = new Date(Date.UTC(targetYear, normalisedMonth, clampedDay + (shift.days ?? 0)));
  return shifted.toISOString().slice(0, 10);
}
