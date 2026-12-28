import { DailyBar } from './tradeLevels';
import { IDEA_STYLES, IdeaStyle } from './ideaValidation';

export const BUY_ACTIONS = ['BUY', 'ADD'] as const;
export const SELL_ACTIONS = ['TRIM', 'SELL'] as const;
export const ENTRY_WINDOW_TRADING_DAYS = 10;
export const JUDGEMENT_TRADING_DAYS = 20;

export type IdeaAction = 'BUY' | 'ADD' | 'HOLD' | 'TRIM' | 'SELL';
export type ClosedIdeaStatus = 'target_hit' | 'stop_hit' | 'expired' | 'not_triggered';
export type IdeaStatus = 'open' | 'replaced' | ClosedIdeaStatus;

export interface TrackedIdea {
  action: IdeaAction;
  entryLow: number;
  entryHigh: number;
  target: number;
  stop: number | null;
  priceAtIssue: number;
  issuedOn: string;
  horizonEndsOn: string;
}

export interface IdeaOutcome {
  status: ClosedIdeaStatus;
  closedOn: string;
  closePrice: number | null;
}

function isBuyAction(action: IdeaAction): boolean {
  return (BUY_ACTIONS as readonly string[]).includes(action);
}

function expiredIfHorizonPassed(
  idea: TrackedIdea,
  bars: DailyBar[],
  asOf: string
): IdeaOutcome | null {
  if (idea.horizonEndsOn > asOf) return null;
  const withinHorizon = bars.filter((bar) => bar.date <= idea.horizonEndsOn);
  const lastBar = withinHorizon[withinHorizon.length - 1];
  return { status: 'expired', closedOn: asOf, closePrice: lastBar ? lastBar.close : null };
}

function evaluateBuyIdea(idea: TrackedIdea, bars: DailyBar[], asOf: string): IdeaOutcome | null {
  const entryWindow = bars.slice(0, ENTRY_WINDOW_TRADING_DAYS);
  const entered = entryWindow.some((bar) => bar.low <= idea.entryHigh && bar.high >= idea.entryLow);
  if (!entered) {
    if (entryWindow.length === ENTRY_WINDOW_TRADING_DAYS) {
      return {
        status: 'not_triggered',
        closedOn: entryWindow[ENTRY_WINDOW_TRADING_DAYS - 1].date,
        closePrice: null,
      };
    }
    return expiredIfHorizonPassed(idea, bars, asOf);
  }

  const withinHorizon = bars.filter((bar) => bar.date <= idea.horizonEndsOn);
  for (const bar of withinHorizon) {
    if (idea.stop !== null && bar.low <= idea.stop) {
      return { status: 'stop_hit', closedOn: bar.date, closePrice: idea.stop };
    }
    if (bar.high >= idea.target) {
      return { status: 'target_hit', closedOn: bar.date, closePrice: idea.target };
    }
  }
  return expiredIfHorizonPassed(idea, bars, asOf);
}

function evaluateSellIdea(idea: TrackedIdea, bars: DailyBar[], asOf: string): IdeaOutcome | null {
  const judgementBar = bars[JUDGEMENT_TRADING_DAYS - 1];
  if (!judgementBar) return expiredIfHorizonPassed(idea, bars, asOf);
  const priceFell = judgementBar.close < idea.priceAtIssue;
  return {
    status: priceFell ? 'target_hit' : 'stop_hit',
    closedOn: judgementBar.date,
    closePrice: judgementBar.close,
  };
}

export function evaluateIdea(
  idea: TrackedIdea,
  barsAfterEntry: DailyBar[],
  asOf: string
): IdeaOutcome | null {
  const bars = barsAfterEntry.filter((bar) => bar.date > idea.issuedOn);
  if (idea.action === 'HOLD') return expiredIfHorizonPassed(idea, bars, asOf);
  if (isBuyAction(idea.action)) return evaluateBuyIdea(idea, bars, asOf);
  return evaluateSellIdea(idea, bars, asOf);
}

export function signedReturnPercent(
  action: IdeaAction,
  priceAtIssue: number,
  closePrice: number | null
): number | null {
  if (closePrice === null || priceAtIssue <= 0 || action === 'HOLD') return null;
  const movePercent = ((closePrice - priceAtIssue) / priceAtIssue) * 100;
  return isBuyAction(action) ? movePercent : -movePercent;
}

export interface TrackRecordRow extends OutcomeRow {
  style: IdeaStyle;
}

export interface StyleTrackRecord extends OutcomeStats {
  style: IdeaStyle;
}

const RESOLVED_STATUSES: readonly IdeaStatus[] = ['target_hit', 'stop_hit'];
const CLOSED_STATUSES: readonly IdeaStatus[] = [
  'target_hit',
  'stop_hit',
  'expired',
  'not_triggered',
];

function average(values: number[]): number | null {
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export interface OutcomeRow {
  action: IdeaAction;
  status: IdeaStatus;
  priceAtIssue: number;
  closePrice: number | null;
  netReturnPercent?: number | null;
  niftyReturnPercent?: number | null;
  alphaPercent?: number | null;
}

export interface BenchmarkStats {
  averageNetReturnPercent: number | null;
  averageNiftyReturnPercent: number | null;
  averageAlphaPercent: number | null;
  averageComparedGrossReturnPercent: number | null;
  averageComparedNetReturnPercent: number | null;
  beatNiftyCount: number;
  benchmarkComparedCount: number;
}

export interface OutcomeStats extends BenchmarkStats {
  openCount: number;
  closedCount: number;
  resolvedCount: number;
  hits: number;
  hitRatePercent: number | null;
  averageReturnPercent: number | null;
}

function presentNumbers(values: (number | null | undefined)[]): number[] {
  return values.filter((value): value is number => typeof value === 'number');
}

function isBenchmarkCompared(row: OutcomeRow): boolean {
  return typeof row.niftyReturnPercent === 'number' && typeof row.alphaPercent === 'number';
}

export function summariseBenchmark(closedRows: OutcomeRow[]): BenchmarkStats {
  const compared = closedRows.filter(isBenchmarkCompared);
  return {
    averageNetReturnPercent: average(presentNumbers(closedRows.map((row) => row.netReturnPercent))),
    averageNiftyReturnPercent: average(
      presentNumbers(compared.map((row) => row.niftyReturnPercent))
    ),
    averageAlphaPercent: average(presentNumbers(compared.map((row) => row.alphaPercent))),
    averageComparedGrossReturnPercent: average(
      presentNumbers(
        compared.map((row) => signedReturnPercent(row.action, row.priceAtIssue, row.closePrice))
      )
    ),
    averageComparedNetReturnPercent: average(
      presentNumbers(compared.map((row) => row.netReturnPercent))
    ),
    beatNiftyCount: compared.filter((row) => (row.alphaPercent ?? 0) > 0).length,
    benchmarkComparedCount: compared.length,
  };
}

export function summariseOutcomes(rows: OutcomeRow[]): OutcomeStats {
  const closed = rows.filter((row) => CLOSED_STATUSES.includes(row.status));
  const resolved = closed.filter((row) => RESOLVED_STATUSES.includes(row.status));
  const hits = resolved.filter((row) => row.status === 'target_hit').length;
  const returns = closed
    .map((row) => signedReturnPercent(row.action, row.priceAtIssue, row.closePrice))
    .filter((value): value is number => value !== null);
  return {
    openCount: rows.filter((row) => row.status === 'open').length,
    closedCount: closed.length,
    resolvedCount: resolved.length,
    hits,
    hitRatePercent: resolved.length ? (hits / resolved.length) * 100 : null,
    averageReturnPercent: average(returns),
    ...summariseBenchmark(closed),
  };
}

function summariseStyle(style: IdeaStyle, rows: TrackRecordRow[]): StyleTrackRecord {
  return { style, ...summariseOutcomes(rows.filter((row) => row.style === style)) };
}

export function summariseTrackRecord(rows: TrackRecordRow[]): StyleTrackRecord[] {
  return IDEA_STYLES.map((style) => summariseStyle(style, rows));
}
