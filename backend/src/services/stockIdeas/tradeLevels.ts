export interface DailyBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface DailyClose {
  date: string;
  close: number;
}

export interface Pivot {
  index: number;
  date: string;
  price: number;
}

export interface TechnicalSnapshot {
  lastClose: number;
  lastDate: string;
  ema20: number | null;
  ema50: number | null;
  sma200: number | null;
  rsi14: number | null;
  atr14: number;
  high52w: number;
  low52w: number;
  support: number | null;
  resistance: number | null;
  swingLows: Pivot[];
  swingHighs: Pivot[];
}

export interface SwingCandidate {
  anchor: number;
  anchorKind: 'support' | 'ema20';
  entryLow: number;
  entryHigh: number;
  stop: number;
  targets: number[];
  rewardRisk: number;
  horizonWeeks: { min: number; max: number };
}

export interface AnalystCoverage {
  targetMean: number | null;
  targetHigh: number | null;
  targetLow: number | null;
  analystCount: number;
}

export interface LongTermCandidate {
  buyBelow: number | null;
  analystMean: number | null;
  analystHigh: number | null;
  analystLow: number | null;
  analystCount: number;
  horizonMonths: { min: number; max: number };
}

export const MIN_BARS_FOR_SNAPSHOT = 60;
const EMA_SHORT_PERIOD = 20;
const EMA_MID_PERIOD = 50;
const SMA_LONG_PERIOD = 200;
const RSI_PERIOD = 14;
const ATR_PERIOD = 14;
const RSI_NEUTRAL = 50;
const PIVOT_WINDOW = 3;
const TRADING_DAYS_IN_YEAR = 252;
const ENTRY_ZONE_ATR = 0.5;
const NEAR_ANCHOR_ATR = 2;
const STOP_BUFFER_ATR = 0.25;
export const ATR_STOP_MULTIPLE = 1.5;
const MIN_STOP_ATR = 1;
const TWO_R_MULTIPLE = 2;
const MIN_REWARD_RISK = 1.5;
const SWING_HORIZON_WEEKS = { min: 2, max: 8 };
const LONG_TERM_HORIZON_MONTHS = { min: 6, max: 24 };
const ANALYST_MIN_COUNT = 3;
const MARGIN_OF_SAFETY = 0.15;
const LONG_TERM_ZONE_BELOW_BUY = 0.1;
const PRICE_DECIMALS = 2;

function roundPrice(value: number): number {
  const factor = 10 ** PRICE_DECIMALS;
  return Math.round(value * factor) / factor;
}

export function exponentialMovingAverage(closes: number[], period: number): number | null {
  if (closes.length < period) return null;
  const smoothing = 2 / (period + 1);
  let average = closes.slice(0, period).reduce((sum, close) => sum + close, 0) / period;
  for (const close of closes.slice(period)) {
    average = close * smoothing + average * (1 - smoothing);
  }
  return average;
}

export function simpleMovingAverage(closes: number[], period: number): number | null {
  if (closes.length < period) return null;
  const window = closes.slice(-period);
  return window.reduce((sum, close) => sum + close, 0) / period;
}

export function relativeStrengthIndex(closes: number[], period = RSI_PERIOD): number | null {
  if (closes.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change >= 0) gains += change;
    else losses -= change;
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (averageLoss === 0) return averageGain === 0 ? RSI_NEUTRAL : 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

function trueRange(bar: DailyBar, previousClose: number): number {
  return Math.max(
    bar.high - bar.low,
    Math.abs(bar.high - previousClose),
    Math.abs(bar.low - previousClose)
  );
}

export function averageTrueRange(bars: DailyBar[], period = ATR_PERIOD): number | null {
  if (bars.length <= period) return null;
  const ranges = bars.slice(1).map((bar, index) => trueRange(bar, bars[index].close));
  let average = ranges.slice(0, period).reduce((sum, range) => sum + range, 0) / period;
  for (const range of ranges.slice(period)) {
    average = (average * (period - 1) + range) / period;
  }
  return average;
}

export function findPivots(bars: DailyBar[], kind: 'low' | 'high', radius = PIVOT_WINDOW): Pivot[] {
  const pivots: Pivot[] = [];
  for (let index = radius; index < bars.length - radius; index++) {
    const value = bars[index][kind];
    const neighbourhood = bars.slice(index - radius, index + radius + 1);
    const isPivot = neighbourhood.every((bar, offset) => {
      if (offset === radius) return true;
      return kind === 'low' ? bar.low > value : bar.high < value;
    });
    if (isPivot) pivots.push({ index, date: bars[index].date, price: value });
  }
  return pivots;
}

export function buildTechnicalSnapshot(bars: DailyBar[]): TechnicalSnapshot | null {
  if (bars.length < MIN_BARS_FOR_SNAPSHOT) return null;
  const closes = bars.map((bar) => bar.close);
  const atr14 = averageTrueRange(bars);
  if (atr14 === null || atr14 <= 0) return null;
  const lastBar = bars[bars.length - 1];
  const yearBars = bars.slice(-TRADING_DAYS_IN_YEAR);
  const lastClose = lastBar.close;
  const swingLows = findPivots(bars, 'low');
  const swingHighs = findPivots(bars, 'high');
  const supportPrices = swingLows.map((pivot) => pivot.price).filter((price) => price < lastClose);
  const resistancePrices = swingHighs
    .map((pivot) => pivot.price)
    .filter((price) => price > lastClose);

  return {
    lastClose,
    lastDate: lastBar.date,
    ema20: exponentialMovingAverage(closes, EMA_SHORT_PERIOD),
    ema50: exponentialMovingAverage(closes, EMA_MID_PERIOD),
    sma200: simpleMovingAverage(closes, SMA_LONG_PERIOD),
    rsi14: relativeStrengthIndex(closes),
    atr14,
    high52w: Math.max(...yearBars.map((bar) => bar.high)),
    low52w: Math.min(...yearBars.map((bar) => bar.low)),
    support: supportPrices.length ? Math.max(...supportPrices) : null,
    resistance: resistancePrices.length ? Math.min(...resistancePrices) : null,
    swingLows,
    swingHighs,
  };
}

function nearestAnchor(
  snapshot: TechnicalSnapshot
): { price: number; kind: 'support' | 'ema20' } | null {
  const anchors: { price: number; kind: 'support' | 'ema20' }[] = [];
  if (snapshot.support !== null) anchors.push({ price: snapshot.support, kind: 'support' });
  if (snapshot.ema20 !== null && snapshot.ema20 < snapshot.lastClose) {
    anchors.push({ price: snapshot.ema20, kind: 'ema20' });
  }
  if (!anchors.length) return null;
  return anchors.reduce((best, anchor) => (anchor.price > best.price ? anchor : best));
}

function stopPrice(snapshot: TechnicalSnapshot, entryLow: number): number {
  const { atr14 } = snapshot;
  const atrStop = entryLow - ATR_STOP_MULTIPLE * atr14;
  const lowsBelowEntry = snapshot.swingLows.filter((pivot) => pivot.price < entryLow);
  const swingLow = lowsBelowEntry[lowsBelowEntry.length - 1];
  const tighterStop = swingLow
    ? Math.max(swingLow.price - STOP_BUFFER_ATR * atr14, atrStop)
    : atrStop;
  return Math.min(tighterStop, entryLow - MIN_STOP_ATR * atr14);
}

export function buildSwingCandidate(snapshot: TechnicalSnapshot): SwingCandidate | null {
  const anchor = nearestAnchor(snapshot);
  if (!anchor) return null;
  const { atr14, lastClose } = snapshot;
  if (lastClose - anchor.price > NEAR_ANCHOR_ATR * atr14) return null;

  const entryLow = anchor.price;
  const entryHigh = Math.min(anchor.price + ENTRY_ZONE_ATR * atr14, lastClose);
  if (entryHigh <= entryLow) return null;

  const entryMid = (entryLow + entryHigh) / 2;
  const stop = stopPrice(snapshot, entryLow);
  const risk = entryMid - stop;
  if (risk <= 0) return null;

  const twoR = entryMid + TWO_R_MULTIPLE * risk;
  const resistance = snapshot.swingHighs
    .map((pivot) => pivot.price)
    .filter((price) => price > entryHigh)
    .reduce<number | null>(
      (nearest, price) => (nearest === null || price < nearest ? price : nearest),
      null
    );
  const primaryTarget = resistance ?? twoR;
  const rewardRisk = (primaryTarget - entryMid) / risk;
  if (rewardRisk < MIN_REWARD_RISK) return null;

  const targets = [...new Set([primaryTarget, twoR].map(roundPrice))].sort((a, b) => a - b);
  return {
    anchor: roundPrice(anchor.price),
    anchorKind: anchor.kind,
    entryLow: roundPrice(entryLow),
    entryHigh: roundPrice(entryHigh),
    stop: roundPrice(stop),
    targets,
    rewardRisk: Math.round(rewardRisk * 100) / 100,
    horizonWeeks: SWING_HORIZON_WEEKS,
  };
}

export function buildLongTermCandidate(coverage: AnalystCoverage): LongTermCandidate {
  const hasCoverage = coverage.analystCount >= ANALYST_MIN_COUNT && coverage.targetMean !== null;
  return {
    buyBelow: hasCoverage ? roundPrice(coverage.targetMean! * (1 - MARGIN_OF_SAFETY)) : null,
    analystMean: coverage.targetMean === null ? null : roundPrice(coverage.targetMean),
    analystHigh: coverage.targetHigh === null ? null : roundPrice(coverage.targetHigh),
    analystLow: coverage.targetLow === null ? null : roundPrice(coverage.targetLow),
    analystCount: coverage.analystCount,
    horizonMonths: LONG_TERM_HORIZON_MONTHS,
  };
}

export function longTermEntryZone(
  candidate: LongTermCandidate
): { entryLow: number; entryHigh: number } | null {
  if (candidate.buyBelow === null) return null;
  return {
    entryLow: roundPrice(candidate.buyBelow * (1 - LONG_TERM_ZONE_BELOW_BUY)),
    entryHigh: candidate.buyBelow,
  };
}
