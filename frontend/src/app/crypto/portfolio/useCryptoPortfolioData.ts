import { useMemo, useCallback, useRef } from 'react';
import { useCryptoCoinPricesQuery, useCryptoTransactionsQuery } from '@myfinances/core/api';
import { useMultipleCoinCandlesQuery } from '@myfinances/core/api/query/crypto';
import { useCapitalGainsQuery } from '@myfinances/core/api/query/capitalGains';
import { holdingXirrPercent } from '@myfinances/core/calc/holdingXirr';
import { computeUnrealizedGains } from '@myfinances/core/calc/unrealizedGains';
import { CryptoTransaction } from '@myfinances/core/types';
import {
  groupCryptoHoldings,
  heldCoinSymbols,
  valueCryptoHoldings,
} from '@myfinances/core/calc/cryptoHoldings';
import { useUrlState } from '@/utils/useUrlState';
import { getPastDate } from '@myfinances/core/calc/chartHelpers';

export interface PortfolioItem {
  coinName: string;
  currency: string;
  balance: number;
  currentPrice: number | null;
  investedAmount: number;
  currentValue: number;
  profitLoss: number;
  profitLossPercentage: number;
}

export const CRYPTO_TIMEFRAMES = [
  { label: '1D', days: 1 },
  { label: '3D', days: 3 },
  { label: '7D', days: 7 },
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '6M', days: 180 },
  { label: '1Y', days: 365 },
  { label: '2Y', days: 730 },
  { label: '3Y', days: 1095 },
  { label: '5Y', days: 1825 },
];

export const COIN_COLORS = [
  '#FF6B6B',
  '#4ECDC4',
  '#45B7D1',
  '#FFA07A',
  '#98D8C8',
  '#F7DC6F',
  '#BB8FCE',
  '#85C1E9',
  '#F8C471',
  '#82E0AA',
  '#F1948A',
  '#76D7C4',
  '#AED6F1',
  '#D7BDE2',
  '#F9E79F',
];

const CRYPTO_TIMEFRAME_LABELS = CRYPTO_TIMEFRAMES.map((t) => t.label) as readonly string[];

export function useCryptoPortfolioData() {
  const [timeframe, setTimeframe] = useUrlState(
    'tf',
    CRYPTO_TIMEFRAMES[6].label,
    CRYPTO_TIMEFRAME_LABELS
  );
  const [selectedCoin, setSelectedCoin] = useUrlState<string>('coin', 'All');
  const chartRef = useRef<HTMLDivElement>(null);

  const selectedTimeframe =
    CRYPTO_TIMEFRAMES.find((tf) => tf.label === timeframe) || CRYPTO_TIMEFRAMES[6];
  const timeframeDays = selectedTimeframe.days;
  const timeframeStart = useMemo(() => getPastDate(timeframeDays), [timeframeDays]);

  const {
    data: transactions,
    isLoading: transactionsLoading,
    error: transactionsError,
  } = useCryptoTransactionsQuery();
  const { data: cgData, isLoading: cgLoading } = useCapitalGainsQuery();

  const investedMap = useMemo(() => groupCryptoHoldings(transactions ?? []), [transactions]);

  const validCoins = useMemo(() => heldCoinSymbols(investedMap), [investedMap]);

  const {
    data: coinPrices,
    isLoading: pricesLoading,
    error: pricesError,
  } = useCryptoCoinPricesQuery(validCoins);

  const portfolioData = useMemo<PortfolioItem[]>(
    () => (coinPrices?.data ? valueCryptoHoldings(investedMap, coinPrices.data) : []),
    [coinPrices, investedMap]
  );

  const { cryptoUnrealized, cryptoUnrealizedByCoin } = useMemo(() => {
    const priceByCoin = new Map<string, number>();
    portfolioData.forEach(({ coinName, currentPrice }) => {
      if (currentPrice && !priceByCoin.has(coinName)) priceByCoin.set(coinName, currentPrice);
    });
    const lots = (cgData?.byAsset?.crypto?.currentLots ?? []).map((lot) => ({
      ...lot,
      key: lot.coinName,
    }));
    const { totals, byKey } = computeUnrealizedGains(lots, priceByCoin, 'crypto');
    const gainByCoin = Object.fromEntries(
      Object.entries(byKey).map(([coinName, split]) => [coinName, split.flat30])
    );
    return { cryptoUnrealized: totals, cryptoUnrealizedByCoin: gainByCoin };
  }, [cgData, portfolioData]);

  const coinColorMap = useMemo(() => {
    const m: Record<string, string> = {};
    portfolioData.forEach((coin, i) => {
      m[coin.currency] = COIN_COLORS[i % COIN_COLORS.length];
    });
    return m;
  }, [portfolioData]);

  const summary = useMemo(() => {
    const totalInvested = portfolioData.reduce((s, i) => s + i.investedAmount, 0);
    const totalCurrentValue = portfolioData.reduce((s, i) => s + i.currentValue, 0);
    const totalProfitLoss = totalCurrentValue - totalInvested;
    return {
      totalInvested,
      totalCurrentValue,
      totalProfitLoss,
      totalProfitLossPercentage: totalInvested > 0 ? (totalProfitLoss / totalInvested) * 100 : 0,
    };
  }, [portfolioData]);

  const xirrValue = useMemo(
    () => (transactions ? holdingXirrPercent(transactions, summary.totalCurrentValue) : null),
    [transactions, summary.totalCurrentValue]
  );

  const coinSymbols = useMemo(
    () => portfolioData.map((c) => c.currency).filter(Boolean),
    [portfolioData]
  );

  const { data: multipleCoinCandles, isLoading: candlesLoading } = useMultipleCoinCandlesQuery(
    coinSymbols,
    '1d'
  );

  const chartData = useMemo(() => {
    if (!portfolioData.length || !multipleCoinCandles) return null;
    const coinSeries: unknown[] = [];
    portfolioData.forEach((coin) => {
      const candles = multipleCoinCandles[coin.currency];
      if (!candles?.length) return;
      const seriesData = candles
        .map((c) => {
          const t = c.time > 1000000000000 ? c.time : c.time * 1000;
          if (t < timeframeStart) return null;
          return [t, c.close * coin.balance];
        })
        .filter(Boolean);
      if (seriesData.length > 0)
        coinSeries.push({
          name: coin.currency,
          data: seriesData,
          color: coinColorMap[coin.currency],
          lineWidth: 2,
          marker: { enabled: false, states: { hover: { enabled: true, radius: 4 } } },
        });
    });
    return coinSeries;
  }, [portfolioData, multipleCoinCandles, timeframeStart, coinColorMap]);

  const getCoinTransactions = useCallback(
    (coin: string) => {
      if (!transactions) return [];
      return transactions.filter(
        (tx: CryptoTransaction) =>
          (tx.coinSymbol?.toUpperCase() || tx.coinName?.toUpperCase()) === coin
      );
    },
    [transactions]
  );

  return {
    transactions,
    cgData,
    cgLoading,
    portfolioData,
    cryptoUnrealized,
    cryptoUnrealizedByCoin,
    coinColorMap,
    summary,
    xirrValue,
    multipleCoinCandles,
    chartData,
    getCoinTransactions,
    timeframe,
    setTimeframe,
    selectedCoin,
    setSelectedCoin,
    selectedTimeframe,
    timeframeStart,
    chartRef,
    isLoading: transactionsLoading || pricesLoading,
    isChartLoading: candlesLoading,
    error: transactionsError || pricesError,
  };
}
