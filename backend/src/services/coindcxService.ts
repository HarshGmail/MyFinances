import axios from 'axios';
import logger from '../utils/logger';

interface CoinDCXTicker {
  market: string;
  last_price: string;
  bid: string;
  ask: string;
  high: string;
  low: string;
  volume: string;
  timestamp: number;
  change_24_hour: string;
}

export interface CoinTickerChange {
  price: number;
  changePct24h: number;
}

interface CoinCandle {
  open: string;
  high: number;
  low: number;
  volume: number;
  close: number;
  time: number;
}

const MAX_CANDLES_PER_REQUEST = 1000;

class CoinDCXService {
  private baseUrl = 'https://api.coindcx.com';

  // Get all ticker data (public endpoint)
  async getTickers(): Promise<CoinDCXTicker[]> {
    try {
      logger.info('Fetching CoinDCX tickers...');
      const response = await axios.get(`${this.baseUrl}/exchange/ticker`, {
        timeout: 10000,
      });
      logger.info({ count: response.data.length }, 'Successfully fetched tickers from CoinDCX');
      return response.data;
    } catch (error) {
      logger.error({ err: error }, 'Error fetching CoinDCX tickers');
      throw new Error('Failed to fetch crypto prices from CoinDCX');
    }
  }

  // Get current price for a specific coin
  async getCurrentPrice(coinName: string): Promise<number | null> {
    try {
      const marketPair = this.mapCoinToMarketPair(coinName);
      if (!marketPair) {
        logger.warn({ coinName }, 'No market pair found for coin');
        return null;
      }

      const tickers = await this.getTickers();
      const ticker = tickers.find((ticker) => ticker.market === marketPair);

      if (ticker) {
        const price = parseFloat(ticker.last_price);
        logger.info({ coinName, marketPair, price }, 'Current price fetched');
        return price;
      }
      return null;
    } catch (error) {
      logger.error({ err: error, coinName }, 'Error getting current price for coin');
      return null;
    }
  }

  private mapCoinToMarketPair(coinName: string): string {
    // Since coinName is already in uppercase symbol format (BTC, ETH, etc.)
    // Just append INR to create the market pair
    const marketPair = `${coinName.toUpperCase().trim()}INR`;
    // console.log(`Mapped ${coinName} to ${marketPair}`);
    return marketPair;
  }

  // Get multiple current prices at once
  async getCurrentPrices(coinNames: string[]): Promise<{ [coinName: string]: number | null }> {
    try {
      const tickers = await this.getTickers();
      const prices: { [coinName: string]: number | null } = {};

      for (const coinName of coinNames) {
        const marketPair = this.mapCoinToMarketPair(coinName);
        const ticker = tickers.find((t) => t.market === marketPair);
        prices[coinName] = ticker ? parseFloat(ticker.last_price) : null;

        if (!ticker) {
          logger.warn({ marketPair }, 'No ticker found for market pair');
        }
      }
      return prices;
    } catch (error) {
      logger.error({ err: error }, 'Error getting current prices');
      return {};
    }
  }

  async getTickerChanges(
    coinNames: string[]
  ): Promise<{ [coinName: string]: CoinTickerChange | null }> {
    const tickers = await this.getTickers();
    const tickersByMarket = new Map(tickers.map((t) => [t.market, t]));
    const changes: { [coinName: string]: CoinTickerChange | null } = {};
    for (const coinName of coinNames) {
      const ticker = tickersByMarket.get(this.mapCoinToMarketPair(coinName));
      const price = ticker ? parseFloat(ticker.last_price) : NaN;
      const changePct24h = ticker ? parseFloat(ticker.change_24_hour) : NaN;
      changes[coinName] =
        Number.isFinite(price) && Number.isFinite(changePct24h) ? { price, changePct24h } : null;
    }
    return changes;
  }

  // Fetch public coin candles from CoinDCX
  async getCoinCandles({
    symbol,
    interval = '1d',
    limit = 365,
    startTime,
    endTime,
  }: {
    symbol: string;
    interval?: string;
    limit?: number;
    startTime?: number;
    endTime?: number;
  }): Promise<CoinCandle[]> {
    try {
      if (typeof startTime !== 'number' || typeof endTime !== 'number') {
        throw new Error('startTime and endTime are required and must be numbers');
      }
      const pair = `I-${symbol}_INR`;
      const candlesByTime = new Map<number, CoinCandle>();
      let pageEndTime = endTime;
      let remaining = limit;

      while (remaining > 0 && pageEndTime > startTime) {
        const pageLimit = Math.min(remaining, MAX_CANDLES_PER_REQUEST);
        const url = `https://public.coindcx.com/market_data/candles?pair=${pair}&interval=${interval}&startTime=${startTime}&endTime=${pageEndTime}&limit=${pageLimit}`;
        const response = await axios.get(url);
        const page: CoinCandle[] = Array.isArray(response.data) ? response.data : [];
        page.forEach((candle) => candlesByTime.set(candle.time, candle));
        if (page.length < pageLimit) break;
        remaining -= page.length;
        pageEndTime = Math.min(...page.map((candle) => candle.time)) - 1;
      }

      return [...candlesByTime.values()].sort((a, b) => b.time - a.time);
    } catch (error) {
      logger.error({ err: error }, 'Error fetching coin candles from CoinDCX');
      return [];
    }
  }

  private async delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async getMultipleCoinCandles({
    symbols,
    interval = '1d',
    limit = 365,
    startTime,
    endTime,
  }: {
    symbols: string[];
    interval?: string;
    limit?: number;
    startTime: number;
    endTime: number;
  }): Promise<Record<string, CoinCandle[]>> {
    const results: Record<string, CoinCandle[]> = {};

    for (const symbol of symbols) {
      try {
        const candles = await this.getCoinCandles({
          symbol,
          interval,
          limit,
          startTime,
          endTime,
        });
        results[symbol] = candles;
      } catch (err) {
        logger.error({ err, symbol }, 'Failed to fetch candles for symbol');
        results[symbol] = [];
      }

      // Wait 5 seconds before next request
      await this.delay(5000);
    }

    return results;
  }

  // Test the service
  async testConnection(): Promise<boolean> {
    try {
      const tickers = await this.getTickers();
      logger.info({ count: tickers.length }, 'CoinDCX service test successful');
      return true;
    } catch (error) {
      logger.error({ err: error }, 'CoinDCX service test failed');
      return false;
    }
  }
}

export default new CoinDCXService();
