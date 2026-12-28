import axios from 'axios';
import { StockData, StockSearchResponse } from '../utils/types';
import { defaultStockInfoOptions } from './stockServiceHelper';
import YahooFinance from 'yahoo-finance2';
import { ChartResult } from '../utils/types';
import logger from '../utils/logger';
import { DailyBar, DailyClose } from './stockIdeas/tradeLevels';
import { istDateString } from './stockIdeas/nseClock';
import { FundamentalsProfile, NewsHeadline } from './stockIdeas/types';

const yahooFinance = new YahooFinance();

const QUOTE_FETCH_CONCURRENCY = 5;
const QUOTE_BATCH_DELAY_MS = 300;
const MS_PER_SECOND = 1000;
const MS_PER_DAY = 24 * 60 * 60 * MS_PER_SECOND;
const DAYS_IN_YEAR = 365;
const NSE_SUFFIX = '.NS';
export const NIFTY_50_YAHOO_SYMBOL = '^NSEI';
const NIFTY_LOOKBACK_DAYS = 5 * DAYS_IN_YEAR;

function toYahooSymbol(symbol: string): string {
  return symbol.endsWith(NSE_SUFFIX) ? symbol : `${symbol}${NSE_SUFFIX}`;
}

type ChartInterval = NonNullable<Parameters<typeof yahooFinance.chart>[1]['interval']>;

export class StocksService {
  static async fetchNSEQuotes(symbols: string[]): Promise<Record<string, StockData | null>> {
    const results: [string, StockData | null][] = [];
    const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);

    const fetchOne = async (symbol: string): Promise<[string, StockData | null]> => {
      try {
        const yfSymbol = symbol.endsWith('.NS') ? symbol : `${symbol}.NS`;

        // return:'object' gives { meta, timestamp, indicators } — matching our ChartResult shape
        const chartData = await yahooFinance.chart(yfSymbol, {
          period1: oneYearAgo,
          interval: '1d',
          return: 'object',
        });

        return [
          symbol,
          {
            chart: {
              result: [chartData as unknown as ChartResult],
              error: null,
            },
          },
        ];
      } catch (err: unknown) {
        const error = err as Error;
        logger.error({ err: error, symbol }, 'Yahoo API error');
        return [symbol, null];
      }
    };

    // Batched rather than fully parallel to stay polite to Yahoo's servers
    for (let i = 0; i < symbols.length; i += QUOTE_FETCH_CONCURRENCY) {
      const batch = symbols.slice(i, i + QUOTE_FETCH_CONCURRENCY);
      results.push(...(await Promise.all(batch.map(fetchOne))));

      const hasMore = i + QUOTE_FETCH_CONCURRENCY < symbols.length;
      if (hasMore) {
        await new Promise((res) => setTimeout(res, QUOTE_BATCH_DELAY_MS));
      }
    }

    return Object.fromEntries(results);
  }

  static async searchStocks(query: string): Promise<StockSearchResponse[]> {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&lang=en-US&region=US&quotesCount=6&newsCount=3&listsCount=2&enableFuzzyQuery=false&quotesQueryId=tss_match_phrase_query&multiQuoteQueryId=multi_quote_single_token_query&newsQueryId=news_cie_vespa&enableCb=false&enableNavLinks=true&enableEnhancedTrivialQuery=true&enableResearchReports=true&enableCulturalAssets=true&enableLogoUrl=true&enableLists=false&recommendCount=5&enablePrivateCompany=true`;
    const response = await axios.get(url);
    const quotes: StockSearchResponse[] = response.data.quotes || [];
    // @ts-expect-error stock
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    return quotes.filter((q) => q.exchange === 'NSI').map(({ isYahooFinance, ...rest }) => rest);
  }

  static async getFullStockProfile(symbol: string, range = '1y', interval = '1d') {
    const now = Math.floor(Date.now() / 1000);
    let startTime: number;

    switch (range) {
      case '1d':
        startTime = now - 86400;
        break;
      case '1w':
        startTime = now - 604800;
        break;
      case '1m':
        startTime = now - 2592000;
        break;
      case '3m':
        startTime = now - 7776000;
        break;
      case '6m':
        startTime = now - 15552000;
        break;
      case '5y':
        startTime = now - 157680000;
        break;
      case 'max':
        startTime = 493590046;
        break;
      default:
        startTime = now - 31536000;
    }

    const yfSymbol = symbol.endsWith('.NS') ? symbol : `${symbol}.NS`;
    const encodedSymbol = encodeURIComponent(yfSymbol);
    const encodedInterval = encodeURIComponent(interval);

    const endpoints = [
      // `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${yfSymbol}?formatted=true&modules=incomeStatementHistory%2CcashflowStatementHistory%2CbalanceSheetHistory%2CincomeStatementHistoryQuarterly%2CcashflowStatementHistoryQuarterly%2CbalanceSheetHistoryQuarterly&enablePrivateCompany=true&overnightPrice=true&lang=en-US&region=US&crumb=2mSQjIzO7Qe`,
      // `https://query1.finance.yahoo.com/v7/finance/quote?fields=fiftyTwoWeekHigh%2CfiftyTwoWeekLow%2CfromCurrency%2CfromExchange%2CheadSymbolAsString%2ClogoUrl%2ClongName%2CmarketCap%2CmessageBoardId%2CoptionsType%2CovernightMarketTime%2CovernightMarketPrice%2CovernightMarketChange%2CovernightMarketChangePercent%2CregularMarketTime%2CregularMarketChange%2CregularMarketChangePercent%2CregularMarketOpen%2CregularMarketPrice%2CregularMarketSource%2CregularMarketVolume%2CpostMarketTime%2CpostMarketPrice%2CpostMarketChange%2CpostMarketChangePercent%2CpreMarketTime%2CpreMarketPrice%2CpreMarketChange%2CpreMarketChangePercent%2CshortName%2CtoCurrency%2CtoExchange%2CunderlyingExchangeSymbol%2CunderlyingSymbol%2CstockStory%2CquartrId&formatted=true&imgHeights=50&imgLabels=logoUrl&imgWidths=50&symbols=${yfSymbol}&enablePrivateCompany=true&overnightPrice=true&topPickThisMonth=true&lang=en-US&region=US&crumb=2mSQjIzO7Qe`,
      // `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${yfSymbol}?formatted=true&modules=upgradeDowngradeHistory%2CearningsHistory%2CearningsTrend%2CindustryTrend%2CindexTrend%2CsectorTrend&enablePrivateCompany=true&overnightPrice=true&lang=en-US&region=US&crumb=2mSQjIzO7Qe`,
      `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodedSymbol}?merge=false&padTimeSeries=true&period1=${startTime}&period2=${now}&type=${defaultStockInfoOptions.join('%2C')}&lang=en-US&region=US`,
      `https://query2.finance.yahoo.com/v8/finance/chart/${encodedSymbol}?period1=${startTime}&period2=${now}&interval=${encodedInterval}&includePrePost=true&events=div%7Csplit%7Cearn&lang=en-US&region=US&source=cosaic`,
    ];
    const [trends, rawChartData] = await Promise.all(
      endpoints.map((url) =>
        axios
          .get(url)
          .then((res) => res.data)
          .catch((err) => {
            logger.error({ err, url }, 'Error fetching URL');
            return null;
          })
      )
    );
    const chartData =
      rawChartData ?? (await this.fetchChartViaLibrary(yfSymbol, startTime, interval));

    return {
      trends,
      chartData,
    };
  }
  private static async fetchChartViaLibrary(yfSymbol: string, startTime: number, interval: string) {
    try {
      const result = await yahooFinance.chart(yfSymbol, {
        period1: new Date(startTime * MS_PER_SECOND),
        interval: interval as ChartInterval,
        includePrePost: true,
        return: 'object',
      });
      return { chart: { result: [result], error: null } };
    } catch (err) {
      logger.error({ err, symbol: yfSymbol }, 'yahoo-finance2 chart fallback failed');
      return null;
    }
  }

  static async fetchFinancials(symbol: string) {
    const yfSymbol = symbol.endsWith('.NS') ? symbol : `${symbol}.NS`;
    const modules = [
      'summaryDetail',
      'defaultKeyStatistics',
      'financialData',
      'price',
      'earningsTrend',
    ] as const;

    // Fetch each module independently so a single failure doesn't block the rest
    const results: Record<string, unknown> = {};
    let rateLimitedCount = 0;
    await Promise.all(
      modules.map(async (mod) => {
        try {
          const data = await yahooFinance.quoteSummary(yfSymbol, { modules: [mod] });
          results[mod] = (data as Record<string, unknown>)[mod] ?? null;
        } catch (err) {
          const anyErr = err as Record<string, unknown>;
          const status = (anyErr?.response as Record<string, unknown>)?.status ?? anyErr?.status;
          const isRateLimit =
            status === 429 ||
            (err instanceof Error &&
              (err.message.includes('429') ||
                err.message.toLowerCase().includes('too many requests')));
          if (isRateLimit) {
            rateLimitedCount++;
            logger.warn({ symbol, mod }, 'Yahoo 429 on financials module');
          } else {
            logger.warn({ err, symbol, mod }, 'Yahoo fetch failed for financials module');
          }
          results[mod] = null;
        }
      })
    );

    if (rateLimitedCount === modules.length) {
      const err = Object.assign(new Error('Yahoo Finance rate limit exceeded'), { status: 429 });
      throw err;
    }

    return results;
  }

  static async fetchIndexDailyCloses(
    indexSymbol: string,
    lookbackDays: number
  ): Promise<DailyClose[] | null> {
    const since = new Date(Date.now() - lookbackDays * MS_PER_DAY);
    try {
      const chart = await yahooFinance.chart(indexSymbol, { period1: since, interval: '1d' });
      return chart.quotes.flatMap((quote) =>
        quote.close == null ? [] : [{ date: istDateString(quote.date), close: quote.close }]
      );
    } catch (err) {
      logger.warn({ err, symbol: indexSymbol }, 'Yahoo index daily closes failed');
      return null;
    }
  }

  static fetchNifty50DailyCloses(): Promise<DailyClose[] | null> {
    return this.fetchIndexDailyCloses(NIFTY_50_YAHOO_SYMBOL, NIFTY_LOOKBACK_DAYS);
  }

  static async fetchDailyBars(symbol: string): Promise<DailyBar[] | null> {
    const oneYearAgo = new Date(Date.now() - DAYS_IN_YEAR * MS_PER_DAY);
    try {
      const chart = await yahooFinance.chart(toYahooSymbol(symbol), {
        period1: oneYearAgo,
        interval: '1d',
      });
      return chart.quotes.flatMap((quote) =>
        quote.open == null || quote.high == null || quote.low == null || quote.close == null
          ? []
          : [
              {
                date: istDateString(quote.date),
                open: quote.open,
                high: quote.high,
                low: quote.low,
                close: quote.close,
              },
            ]
      );
    } catch (err) {
      logger.warn({ err, symbol }, 'Yahoo daily bars failed');
      return null;
    }
  }

  static async fetchFundamentalsProfile(symbol: string): Promise<FundamentalsProfile | null> {
    try {
      const summary = await yahooFinance.quoteSummary(toYahooSymbol(symbol), {
        modules: ['price', 'financialData', 'defaultKeyStatistics', 'summaryDetail'],
      });
      const financial = summary.financialData;
      const keyStatistics = summary.defaultKeyStatistics;
      return {
        name: summary.price?.longName ?? summary.price?.shortName ?? symbol,
        forwardPE: keyStatistics?.forwardPE ?? null,
        priceToBook: keyStatistics?.priceToBook ?? null,
        returnOnEquity: financial?.returnOnEquity ?? null,
        revenueGrowth: financial?.revenueGrowth ?? null,
        earningsGrowth: financial?.earningsGrowth ?? null,
        debtToEquity: financial?.debtToEquity ?? null,
        analystTargetMean: financial?.targetMeanPrice ?? null,
        analystTargetHigh: financial?.targetHighPrice ?? null,
        analystTargetLow: financial?.targetLowPrice ?? null,
        analystCount: financial?.numberOfAnalystOpinions ?? 0,
        fiftyTwoWeekHigh: summary.summaryDetail?.fiftyTwoWeekHigh ?? null,
      };
    } catch (err) {
      logger.warn({ err, symbol }, 'Yahoo fundamentals profile failed');
      return null;
    }
  }

  static async fetchYahooNews(symbol: string, limit: number): Promise<NewsHeadline[]> {
    try {
      const result = await yahooFinance.search(toYahooSymbol(symbol), {
        newsCount: limit,
        quotesCount: 0,
      });
      return (result.news ?? []).map((item) => ({
        title: item.title,
        source: item.publisher ?? 'Yahoo Finance',
        link: item.link,
        publishedAt: new Date(item.providerPublishTime).toISOString(),
      }));
    } catch (err) {
      logger.warn({ err, symbol }, 'Yahoo news search failed');
      return [];
    }
  }

  static async fetchBatchPrices(symbols: string[]): Promise<Record<string, number | null>> {
    const yfSymbols = symbols.map(toYahooSymbol);
    try {
      const quotes = await yahooFinance.quote(yfSymbols, { return: 'array' });
      const bySymbol = new Map(quotes.map((quote) => [quote.symbol, quote.regularMarketPrice]));
      return Object.fromEntries(
        symbols.map((symbol) => [symbol, bySymbol.get(toYahooSymbol(symbol)) ?? null])
      );
    } catch (err) {
      logger.warn({ err, count: symbols.length }, 'Yahoo batch quote failed');
      return Object.fromEntries(symbols.map((symbol) => [symbol, null]));
    }
  }

  static async fetchCurrentPrices(symbols: string[]): Promise<Record<string, number | null>> {
    const quotes = await this.fetchNSEQuotes(symbols);
    return Object.fromEntries(
      symbols.map((symbol) => [
        symbol,
        quotes[symbol]?.chart?.result?.[0]?.meta?.regularMarketPrice ?? null,
      ])
    );
  }
}
