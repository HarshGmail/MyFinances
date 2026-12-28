import logger from '../../utils/logger';
import { StocksService } from '../stocksService';
import { DailyClose } from './tradeLevels';

export type NiftySeries = DailyClose[];

export const NIFTY_CACHE_TTL_MS = 3 * 60 * 60 * 1000;
export const NIFTY_FETCH_TIMEOUT_MS = 10 * 1000;

const PERCENT = 100;

export function closeOnOrBefore(series: NiftySeries, date: string): number | null {
  let latest: number | null = null;
  for (const entry of series) {
    if (entry.date > date) break;
    latest = entry.close;
  }
  return latest;
}

export function niftyReturnPercent(
  series: NiftySeries | null,
  fromDate: string,
  toDate: string
): number | null {
  if (!series) return null;
  const start = closeOnOrBefore(series, fromDate);
  const end = closeOnOrBefore(series, toDate);
  if (start === null || end === null || start <= 0) return null;
  return ((end - start) / start) * PERCENT;
}

interface NiftyLoaderDependencies {
  fetchCloses: () => Promise<DailyClose[] | null>;
  now: () => number;
  ttlMs: number;
}

interface CachedSeries {
  series: NiftySeries;
  fetchedAt: number;
}

export function resolveNullAfter<T>(work: Promise<T | null>, timeoutMs: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  return Promise.race([work.catch(() => null), timeout]).finally(() => clearTimeout(timer));
}

function sortedByDate(closes: DailyClose[]): NiftySeries {
  return [...closes].sort((a, b) => a.date.localeCompare(b.date));
}

export function createNiftySeriesLoader(
  dependencies: NiftyLoaderDependencies
): () => Promise<NiftySeries | null> {
  let cached: CachedSeries | null = null;
  let inFlight: Promise<NiftySeries | null> | null = null;

  async function refresh(): Promise<NiftySeries | null> {
    const closes = await dependencies.fetchCloses();
    if (closes && closes.length > 0) {
      cached = { series: sortedByDate(closes), fetchedAt: dependencies.now() };
      return cached.series;
    }
    logger.warn('Nifty 50 series unavailable, benchmark fields will be empty');
    return cached ? cached.series : null;
  }

  return async function loadNiftySeries(): Promise<NiftySeries | null> {
    if (cached && dependencies.now() - cached.fetchedAt < dependencies.ttlMs) return cached.series;
    if (!inFlight) {
      inFlight = refresh().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };
}

export const loadNiftySeries = createNiftySeriesLoader({
  fetchCloses: () =>
    resolveNullAfter(StocksService.fetchNifty50DailyCloses(), NIFTY_FETCH_TIMEOUT_MS),
  now: () => Date.now(),
  ttlMs: NIFTY_CACHE_TTL_MS,
});
