import { z } from 'zod';
import {
  ATR_STOP_MULTIPLE,
  LongTermCandidate,
  SwingCandidate,
  TechnicalSnapshot,
} from './tradeLevels';

export const IDEA_ACTIONS = ['BUY', 'ADD', 'HOLD', 'TRIM', 'SELL'] as const;
export const IDEA_CONFIDENCE_LEVELS = ['low', 'medium', 'high'] as const;
export const IDEA_STYLES = ['swing', 'longTerm'] as const;
export const MAX_THESIS_BULLETS = 4;
export const MAX_RISK_BULLETS = 3;
const MAX_TEXT_LENGTH = 300;
const MAX_HORIZON_LENGTH = 60;
export const PRICE_TOLERANCE = 0.01;

const BUYING_ACTIONS = new Set<string>(['BUY', 'ADD']);

export const ideaSchema = z.object({
  action: z.enum(IDEA_ACTIONS),
  entryLow: z.number().positive(),
  entryHigh: z.number().positive(),
  target: z.number().positive(),
  stop: z.number().positive().nullable(),
  horizon: z.string().min(1).max(MAX_HORIZON_LENGTH),
  confidence: z.enum(IDEA_CONFIDENCE_LEVELS),
  thesis: z.array(z.string().min(1).max(MAX_TEXT_LENGTH)).max(MAX_THESIS_BULLETS),
  risks: z.array(z.string().min(1).max(MAX_TEXT_LENGTH)).max(MAX_RISK_BULLETS),
  newsUsed: z.array(z.number().int().nonnegative()),
});

export const recordIdeasOutputSchema = z.object({
  swing: ideaSchema.nullable(),
  longTerm: ideaSchema.nullable(),
});

export type AiIdea = z.infer<typeof ideaSchema>;
export type RecordIdeasOutput = z.infer<typeof recordIdeasOutputSchema>;
export type IdeaStyle = (typeof IDEA_STYLES)[number];

export type IdeaCheck = { ok: true } | { ok: false; reason: string };

function isWithinBand(value: number, pool: number[]): boolean {
  const low = Math.min(...pool) * (1 - PRICE_TOLERANCE);
  const high = Math.max(...pool) * (1 + PRICE_TOLERANCE);
  return value >= low && value <= high;
}

export function swingLevelPool(
  snapshot: TechnicalSnapshot,
  candidate: SwingCandidate | null
): number[] {
  const atrStop = snapshot.lastClose - ATR_STOP_MULTIPLE * snapshot.atr14;
  const base = [
    snapshot.lastClose,
    snapshot.ema20,
    snapshot.ema50,
    snapshot.sma200,
    snapshot.support,
    snapshot.resistance,
    snapshot.high52w,
    snapshot.low52w,
    atrStop,
  ];
  const fromCandidate = candidate
    ? [candidate.entryLow, candidate.entryHigh, candidate.stop, ...candidate.targets]
    : [];
  return [...base, ...fromCandidate].filter(
    (value): value is number => value !== null && value > 0
  );
}

export function longTermLevelPool(
  snapshot: Pick<TechnicalSnapshot, 'lastClose' | 'high52w' | 'low52w'>,
  candidate: LongTermCandidate
): number[] {
  return [
    snapshot.lastClose,
    snapshot.high52w,
    snapshot.low52w,
    candidate.buyBelow,
    candidate.analystMean,
    candidate.analystHigh,
    candidate.analystLow,
  ].filter((value): value is number => value !== null && value > 0);
}

export function checkAiIdea(
  idea: AiIdea,
  style: IdeaStyle,
  pool: number[],
  headlineCount: number
): IdeaCheck {
  if (!pool.length) return { ok: false, reason: 'no computed levels for this style' };
  const { entryLow, entryHigh, target, stop } = idea;
  const numbers = [entryLow, entryHigh, target, ...(stop === null ? [] : [stop])];
  if (!numbers.every((value) => isWithinBand(value, pool))) {
    return { ok: false, reason: 'a level is outside the computed candidate levels' };
  }
  if (entryLow > entryHigh) return { ok: false, reason: 'entry zone is inverted' };
  if (style === 'swing' && stop === null) return { ok: false, reason: 'swing idea has no stop' };
  if (BUYING_ACTIONS.has(idea.action)) {
    if (entryHigh >= target) return { ok: false, reason: 'entry is not below target' };
    if (stop !== null && stop >= entryLow) return { ok: false, reason: 'stop is not below entry' };
  }
  if (idea.newsUsed.some((index) => index >= headlineCount)) {
    return { ok: false, reason: 'refers to a headline that does not exist' };
  }
  return { ok: true };
}

export interface ValidatedIdeas {
  accepted: Partial<Record<IdeaStyle, AiIdea>>;
  rejected: { style: IdeaStyle; action: string; reason: string }[];
}

export function validateAiOutput(
  output: RecordIdeasOutput,
  pools: Record<IdeaStyle, number[]>,
  headlineCount: number
): ValidatedIdeas {
  const accepted: Partial<Record<IdeaStyle, AiIdea>> = {};
  const rejected: ValidatedIdeas['rejected'] = [];
  for (const style of IDEA_STYLES) {
    const idea = output[style];
    if (!idea) continue;
    const check = checkAiIdea(idea, style, pools[style], headlineCount);
    if (check.ok) accepted[style] = idea;
    else rejected.push({ style, action: idea.action, reason: check.reason });
  }
  return { accepted, rejected };
}
