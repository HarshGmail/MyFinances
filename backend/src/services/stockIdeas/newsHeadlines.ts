import axios from 'axios';
import { XMLParser } from 'fast-xml-parser';
import { getCachedWithMaxAgeMs, setCache } from '../../utils/priceCache';
import logger from '../../utils/logger';
import { StocksService } from '../stocksService';
import { NewsHeadline } from './types';

export const NEWS_CACHE_MS = 6 * 60 * 60 * 1000;
export const MAX_HEADLINES = 8;
const GOOGLE_NEWS_ENDPOINT = 'https://news.google.com/rss/search';
const GOOGLE_NEWS_TIMEOUT_MS = 10_000;
const BROWSER_USER_AGENT = 'Mozilla/5.0 (compatible; Ved-stock-ideas/1.0)';

interface GoogleNewsItem {
  title?: unknown;
  link?: unknown;
  pubDate?: unknown;
  source?: { '#text'?: unknown } | unknown;
}

const rssParser = new XMLParser({
  ignoreAttributes: false,
  isArray: (name) => name === 'item',
});

export function googleNewsUrl(companyName: string): string {
  const query = encodeURIComponent(`${companyName} stock when:14d`);
  return `${GOOGLE_NEWS_ENDPOINT}?q=${query}&hl=en-IN&gl=IN&ceid=IN:en`;
}

function textOf(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function sourceOf(source: GoogleNewsItem['source']): string {
  if (source && typeof source === 'object' && '#text' in source) {
    return textOf((source as { '#text'?: unknown })['#text']) || 'Google News';
  }
  return 'Google News';
}

export function parseGoogleNewsRss(xml: string): NewsHeadline[] {
  const parsed = rssParser.parse(xml) as { rss?: { channel?: { item?: GoogleNewsItem[] } } };
  const items = parsed.rss?.channel?.item ?? [];
  return items.flatMap((item) => {
    const title = textOf(item.title);
    const link = textOf(item.link);
    const publishedMs = Date.parse(textOf(item.pubDate));
    if (!title || !link || Number.isNaN(publishedMs)) return [];
    return [
      {
        title,
        source: sourceOf(item.source),
        link,
        publishedAt: new Date(publishedMs).toISOString(),
      },
    ];
  });
}

async function fetchGoogleNews(companyName: string): Promise<NewsHeadline[]> {
  try {
    const response = await axios.get<string>(googleNewsUrl(companyName), {
      timeout: GOOGLE_NEWS_TIMEOUT_MS,
      responseType: 'text',
      headers: { 'User-Agent': BROWSER_USER_AGENT },
    });
    return parseGoogleNewsRss(response.data);
  } catch (err) {
    logger.warn({ err, companyName }, 'Google News RSS fetch failed');
    return [];
  }
}

export function mergeHeadlines(headlines: NewsHeadline[], limit = MAX_HEADLINES): NewsHeadline[] {
  const seenTitles = new Set<string>();
  return headlines
    .filter((headline) => {
      const key = headline.title.toLowerCase();
      if (seenTitles.has(key)) return false;
      seenTitles.add(key);
      return true;
    })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, limit);
}

export async function fetchRecentHeadlines(
  symbol: string,
  companyName: string
): Promise<NewsHeadline[]> {
  const cacheKey = `stock:news:${symbol}`;
  const cached = await getCachedWithMaxAgeMs<NewsHeadline[]>(cacheKey, NEWS_CACHE_MS);
  if (cached) return cached;

  const [googleHeadlines, yahooHeadlines] = await Promise.all([
    fetchGoogleNews(companyName),
    StocksService.fetchYahooNews(symbol, MAX_HEADLINES),
  ]);
  const headlines = mergeHeadlines([...googleHeadlines, ...yahooHeadlines]);
  if (headlines.length) await setCache(cacheKey, headlines);
  return headlines;
}
