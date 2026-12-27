import { z } from 'zod';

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
