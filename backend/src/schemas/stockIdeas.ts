import { z } from 'zod';
import { IDEA_ACTIONS, IDEA_CONFIDENCE_LEVELS } from '../services/stockIdeas/ideaValidation';

const MAX_WATCHLIST_SYMBOLS = 100;
const MAX_SYMBOL_LENGTH = 40;
const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;
const EXCHANGE_SUFFIX_PATTERN = /\.(NS|BO|BSE|NSE|MCX)$/;
const TICKER_PATTERN = /^[A-Z0-9&-]+$/;

export function normalizeTicker(raw: string): string {
  return raw.trim().toUpperCase().replace(EXCHANGE_SUFFIX_PATTERN, '');
}

export const tickerSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_SYMBOL_LENGTH)
  .transform(normalizeTicker)
  .pipe(z.string().regex(TICKER_PATTERN));

export const stockWatchlistSchema = z.object({
  symbols: z.array(tickerSchema).max(MAX_WATCHLIST_SYMBOLS),
});

export const ideaStyleSchema = z.enum(['swing', 'longTerm']);

export const linkIdeaTransactionSchema = z.object({
  transactionId: z.string().regex(OBJECT_ID_PATTERN),
});

export function isObjectIdString(value: string): boolean {
  return OBJECT_ID_PATTERN.test(value);
}

const MAX_SUBMITTED_THESIS_BULLETS = 6;
const MAX_SUBMITTED_RISK_BULLETS = 6;
const MAX_SUBMITTED_TEXT_LENGTH = 300;
const MAX_SUBMITTED_HORIZON_LENGTH = 60;
const MAX_SOURCE_MODEL_LENGTH = 60;
const ENTRY_BUYING_ACTIONS: readonly string[] = ['BUY', 'ADD'];

const submittedTextSchema = z.string().trim().min(1).max(MAX_SUBMITTED_TEXT_LENGTH);

function isCoherentBuyLevels(idea: {
  action: string;
  entryLow: number;
  entryHigh: number;
  target: number;
  stop: number | null;
}): boolean {
  if (!ENTRY_BUYING_ACTIONS.includes(idea.action)) return true;
  const stopBelowEntry = idea.stop === null || idea.stop < idea.entryLow;
  return idea.target > idea.entryHigh && stopBelowEntry;
}

export const submitIdeaSchema = z
  .object({
    symbol: tickerSchema,
    style: ideaStyleSchema,
    action: z.enum(IDEA_ACTIONS),
    entryLow: z.number().positive(),
    entryHigh: z.number().positive(),
    target: z.number().positive(),
    stop: z.number().positive().nullable(),
    horizon: z.string().trim().min(1).max(MAX_SUBMITTED_HORIZON_LENGTH),
    confidence: z.enum(IDEA_CONFIDENCE_LEVELS),
    thesis: z.array(submittedTextSchema).min(1).max(MAX_SUBMITTED_THESIS_BULLETS),
    risks: z.array(submittedTextSchema).max(MAX_SUBMITTED_RISK_BULLETS),
    sourceModel: z.string().trim().min(1).max(MAX_SOURCE_MODEL_LENGTH),
  })
  .refine((idea) => idea.entryLow <= idea.entryHigh, {
    message: 'entryLow must not be above entryHigh',
    path: ['entryLow'],
  })
  .refine(isCoherentBuyLevels, {
    message: 'BUY and ADD need target above entryHigh and stop below entryLow',
    path: ['target'],
  });

export type SubmitIdeaInput = z.infer<typeof submitIdeaSchema>;
