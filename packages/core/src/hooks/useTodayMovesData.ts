import { useEffect, useMemo, useState } from 'react';
import {
  useMutualFundTransactionsQuery,
  useMutualFundInfoFetchQuery,
  useMfapiRecentNavQuery,
  useGoldTransactionsQuery,
  useRecentSafeGoldRatesQuery,
  useCryptoTransactionsQuery,
  useCryptoTickerChangesQuery,
} from '../api';
import { useStocksPortfolioQuery } from '../api/query/stocks';
import {
  AssetMove,
  buildCryptoMove,
  buildGoldMove,
  buildMutualFundMove,
  buildStockMove,
  combineMoves,
  topMovers,
} from '../calc/dailyMoves';
import { groupCryptoHoldings, heldCoinSymbols } from '../calc/cryptoHoldings';
import {
  formatIstSessionDate,
  getNseMarketStatus,
  NseMarketStatus,
  STOCK_REFRESH_MS_CLOSED,
  STOCK_REFRESH_MS_OPEN,
} from '../calc/marketHours';
import { totalGoldGrams } from '../calc/goldCategories';
import { buildPriceAvailability, DataFeed, isFeedSettled } from './dataFeeds';

const MARKET_STATUS_POLL_MS = 60 * 1000;

function useNseMarketStatus(): NseMarketStatus {
  const [status, setStatus] = useState<NseMarketStatus>(() => getNseMarketStatus());
  useEffect(() => {
    const id = setInterval(() => setStatus(getNseMarketStatus()), MARKET_STATUS_POLL_MS);
    return () => clearInterval(id);
  }, []);
  return status;
}

export function useTodayMovesData() {
  const marketStatus = useNseMarketStatus();
  const stockRefreshMs = marketStatus === 'open' ? STOCK_REFRESH_MS_OPEN : STOCK_REFRESH_MS_CLOSED;

  const stocksQuery = useStocksPortfolioQuery(false, { refetchInterval: stockRefreshMs });
  const mfTransactionsQuery = useMutualFundTransactionsQuery();
  const mfInfoQuery = useMutualFundInfoFetchQuery();
  const goldTransactionsQuery = useGoldTransactionsQuery();
  const cryptoTransactionsQuery = useCryptoTransactionsQuery();

  const schemeNumbers = useMemo(
    () => Array.from(new Set((mfInfoQuery.data ?? []).map((info) => info.schemeNumber))),
    [mfInfoQuery.data]
  );
  const recentNavQuery = useMfapiRecentNavQuery(schemeNumbers);

  const goldRatesQuery = useRecentSafeGoldRatesQuery();

  const cryptoHoldings = useMemo(
    () => groupCryptoHoldings(cryptoTransactionsQuery.data ?? []),
    [cryptoTransactionsQuery.data]
  );
  const heldCoins = useMemo(() => heldCoinSymbols(cryptoHoldings), [cryptoHoldings]);
  const tickerChangesQuery = useCryptoTickerChangesQuery(heldCoins);

  const lastTradeTime = stocksQuery.data?.summary.lastTradeTime ?? null;
  const stockSessionLabel = lastTradeTime
    ? `Session of ${formatIstSessionDate(lastTradeTime)}`
    : 'Last session';

  const moves = useMemo<AssetMove[]>(() => {
    const built: AssetMove[] = [];
    if (stocksQuery.data) built.push(buildStockMove(stocksQuery.data.portfolio, stockSessionLabel));
    if (mfTransactionsQuery.data && mfInfoQuery.data && recentNavQuery.data) {
      built.push(
        buildMutualFundMove(mfTransactionsQuery.data, mfInfoQuery.data, recentNavQuery.data)
      );
    }
    if (goldTransactionsQuery.data && goldRatesQuery.data) {
      built.push(buildGoldMove(goldTransactionsQuery.data, goldRatesQuery.data.data ?? []));
    }
    if (tickerChangesQuery.data?.data) {
      built.push(buildCryptoMove(cryptoHoldings, tickerChangesQuery.data.data));
    }
    return built.filter((move) => move.currentValue > 0);
  }, [
    stocksQuery.data,
    stockSessionLabel,
    mfTransactionsQuery.data,
    mfInfoQuery.data,
    recentNavQuery.data,
    goldTransactionsQuery.data,
    goldRatesQuery.data,
    cryptoHoldings,
    tickerChangesQuery.data,
  ]);

  const total = useMemo(() => combineMoves(moves), [moves]);
  const movers = useMemo(() => topMovers(moves), [moves]);

  const holdsGold = totalGoldGrams(goldTransactionsQuery.data ?? []) > 0;
  const dataFeeds: DataFeed[] = [
    { label: 'Stocks', query: stocksQuery },
    { label: 'Mutual funds', query: mfTransactionsQuery },
    { label: 'Mutual fund list', query: mfInfoQuery },
    { label: 'Gold', query: goldTransactionsQuery },
    { label: 'Crypto', query: cryptoTransactionsQuery },
    { label: 'Mutual fund NAVs', query: recentNavQuery, needed: schemeNumbers.length > 0 },
    { label: 'Gold rate', query: goldRatesQuery, needed: holdsGold },
    { label: 'Crypto prices', query: tickerChangesQuery, needed: heldCoins.length > 0 },
  ];
  const allQueries = [
    stocksQuery,
    mfTransactionsQuery,
    mfInfoQuery,
    goldTransactionsQuery,
    cryptoTransactionsQuery,
    recentNavQuery,
    goldRatesQuery,
    tickerChangesQuery,
  ];

  const unpricedStocks = (stocksQuery.data?.portfolio ?? [])
    .filter((stock) => stock.numOfShares > 0 && !stock.isDataAvailable)
    .map((stock) => stock.stockName);
  const tickers = tickerChangesQuery.data?.data;
  const unpricedCoins = tickers ? heldCoins.filter((coin) => !tickers[coin]) : [];
  const priceAvailability = buildPriceAvailability(
    dataFeeds,
    [...unpricedStocks, ...unpricedCoins],
    [
      ...(unpricedStocks.length ? [stocksQuery] : []),
      ...(unpricedCoins.length ? [tickerChangesQuery] : []),
    ]
  );

  const isInitialLoad = !dataFeeds.every(isFeedSettled);

  const isRefreshing = allQueries.some((query) => query.isFetching);
  const updateTimestamps = allQueries
    .map((query) => query.dataUpdatedAt)
    .filter((timestamp) => timestamp > 0);
  const lastUpdatedAt = updateTimestamps.length ? Math.max(...updateTimestamps) : null;

  return {
    moves,
    total,
    movers,
    marketStatus,
    lastTradeTime,
    isInitialLoad,
    isRefreshing,
    lastUpdatedAt,
    priceAvailability,
  };
}
