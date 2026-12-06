import { useCallback, useMemo } from 'react';
import groupBy from 'lodash/groupBy';
import {
  useCryptoTransactionsQuery,
  useCryptoCoinPricesQuery,
  useGoldTransactionsQuery,
  useSafeGoldRatesQuery,
  useMutualFundTransactionsQuery,
  useMutualFundInfoFetchQuery,
  useMfapiLatestNavQuery,
  useStockTransactionsQuery,
  useNseQuoteQuery,
} from '@myfinances/core/api';
import {
  OwnedCoin,
  OwnedMutualFund,
  GoldPortfolioData,
  MutualFundPortfolioData,
  PortfolioMetrics,
  OwnedStock,
} from './types';
import { goldCostBasis, totalGoldGrams } from '@myfinances/core/calc/goldCategories';
import { groupCryptoHoldings } from '@myfinances/core/calc/cryptoHoldings';
import { calcMFPortfolio } from '@myfinances/core/calc/portfolioCalculations';

export const usePipData = (selectedCoins: string[], selectedStocks: string[] = []) => {
  // Crypto data queries
  const { data: cryptoTransactions, isLoading: transactionsLoading } = useCryptoTransactionsQuery();

  // Gold data queries
  const { data: goldTransactions, isLoading: goldTransactionsLoading } = useGoldTransactionsQuery();

  // Get current gold rates (last 24 hours)
  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const {
    data: goldRatesData,
    isLoading: goldRatesLoading,
    refetch: refetchGoldRates,
  } = useSafeGoldRatesQuery({
    startDate,
    endDate,
  });

  // Mutual Funds data queries
  const { data: mutualFundsTransactionsData, isLoading: mfTransactionsLoading } =
    useMutualFundTransactionsQuery();
  const { data: mfInfoData, isLoading: mfInfoLoading } = useMutualFundInfoFetchQuery();

  const cryptoInvestedMap = useMemo(
    () => groupCryptoHoldings(cryptoTransactions ?? []),
    [cryptoTransactions]
  );

  // Calculate owned coins
  const ownedCoins: OwnedCoin[] = useMemo(() => {
    return Object.entries(cryptoInvestedMap)
      .filter(([, v]) => v.units > 0)
      .map(([symbol, data]) => ({
        symbol,
        name: data.coinName,
        units: data.units,
        invested: data.invested,
      }));
  }, [cryptoInvestedMap]);

  const ownedMutualFunds: OwnedMutualFund[] = useMemo(() => {
    if (!mutualFundsTransactionsData || !mfInfoData) return [];
    return calcMFPortfolio(mutualFundsTransactionsData, mfInfoData, {})
      .fundData.filter((fund) => fund.totalUnits > 0)
      .map((fund) => ({
        fundName: fund.fundName,
        schemeNumber:
          mfInfoData.find((info) => info.fundName === fund.fundName)?.schemeNumber || null,
        totalUnits: fund.totalUnits,
        totalInvested: fund.totalInvested,
      }));
  }, [mfInfoData, mutualFundsTransactionsData]);

  // Get scheme numbers for NAV fetching
  const schemeNumbers = useMemo(() => {
    const ownedSchemes = ownedMutualFunds.map((fund) => fund.schemeNumber).filter(Boolean);
    return [...new Set(ownedSchemes)];
  }, [ownedMutualFunds]);

  const { data: navHistoryBatch, isLoading: navHistoryLoading, refetch: refetchNavHistory } =
    // @ts-expect-error to be fixed
    useMfapiLatestNavQuery(schemeNumbers);

  // Calculate mutual fund portfolio data
  const mfPortfolioData: MutualFundPortfolioData[] = useMemo(() => {
    if (!navHistoryBatch || !ownedMutualFunds.length) return [];

    return ownedMutualFunds.map((fund) => {
      const navData = navHistoryBatch[fund.schemeNumber || ''];
      const currentNav = navData?.data?.[0]?.nav ? parseFloat(navData.data[0].nav) : null;
      const currentValue = currentNav ? fund.totalUnits * currentNav : null;
      const profitLoss = currentValue ? currentValue - fund.totalInvested : null;
      const profitLossPercentage =
        profitLoss && fund.totalInvested > 0 ? (profitLoss / fund.totalInvested) * 100 : null;

      return {
        ...fund,
        currentNav,
        currentValue,
        profitLoss,
        profitLossPercentage,
      };
    });
  }, [ownedMutualFunds, navHistoryBatch]);

  // Calculate Stocks data
  const { data: stockTransactions, isLoading: stockTxLoading } = useStockTransactionsQuery();

  const ownedStocks: OwnedStock[] = useMemo(() => {
    if (!stockTransactions) return [];
    const grouped = groupBy(stockTransactions, 'stockName'); // base symbol stored as stockName
    return Object.entries(grouped)
      .map(([symbol, txs]) => {
        // credit = buy (+), debit = sell (-)
        const shares = (txs as typeof stockTransactions).reduce((sum, tx) => {
          const q = tx.numOfShares ?? 0;
          return sum + (tx.type === 'credit' ? q : -q);
        }, 0);
        return { symbol: symbol.toUpperCase(), shares };
      })
      .filter((row) => row.shares > 0);
  }, [stockTransactions]);

  // Symbols to quote = owned + selected
  const allStockSymbols = useMemo(() => {
    const owned = ownedStocks.map((s) => s.symbol);
    const selected = (selectedStocks || []).map((s) => s.toUpperCase());
    return [...new Set([...owned, ...selected])];
  }, [ownedStocks, selectedStocks]);

  // Current prices map { [symbol]: price }
  const {
    data: nseQuoteData,
    isLoading: stockQuoteLoading,
    refetch: refetchStockQuotes,
  } = useNseQuoteQuery(allStockSymbols);

  const stockPrices: Record<string, number | null> = useMemo(() => {
    const map: Record<string, number | null> = {};
    if (nseQuoteData) {
      allStockSymbols.forEach((sym) => {
        const d = nseQuoteData[sym];
        const price = d?.chart?.result?.[0]?.meta?.regularMarketPrice ?? null;
        map[sym] = typeof price === 'number' ? price : null;
      });
    }
    return map;
  }, [nseQuoteData, allStockSymbols]);

  // Calculate gold portfolio data
  const goldPortfolioData: GoldPortfolioData | null = useMemo(() => {
    if (!goldTransactions) return null;

    const totalGold = totalGoldGrams(goldTransactions);
    const totalInvested = goldCostBasis(goldTransactions);

    let currentGoldRate = 0;
    if (goldRatesData?.data && goldRatesData.data.length > 0) {
      currentGoldRate = parseFloat(goldRatesData.data[goldRatesData.data.length - 1].rate);
    }

    const currentValue = totalGold * currentGoldRate;
    const profitLoss = currentValue - totalInvested;
    const profitLossPercentage = totalInvested > 0 ? (profitLoss / totalInvested) * 100 : 0;

    return {
      totalGold,
      totalInvested,
      currentValue,
      profitLoss,
      profitLossPercentage,
      currentGoldRate,
    };
  }, [goldTransactions, goldRatesData]);

  // Get all coins for price fetching (owned + selected)
  const allCoinsToFetch = useMemo(() => {
    const ownedSymbols = ownedCoins.map((coin) => coin.symbol);
    return [...new Set([...ownedSymbols, ...selectedCoins])];
  }, [ownedCoins, selectedCoins]);

  const {
    data: coinPrices,
    isLoading: pricesLoading,
    refetch: refetchCoinPrices,
  } = useCryptoCoinPricesQuery(allCoinsToFetch);

  // Calculate crypto portfolio metrics
  const cryptoPortfolioMetrics: PortfolioMetrics | null = useMemo(() => {
    if (!coinPrices?.data) return null;

    let totalInvested = 0;
    let totalCurrentValue = 0;

    ownedCoins.forEach((coin) => {
      const currentPrice = coinPrices.data[coin.symbol] || 0;
      const currentValue = coin.units * currentPrice;

      totalInvested += coin.invested;
      totalCurrentValue += currentValue;
    });

    const profitLoss = totalCurrentValue - totalInvested;
    const profitLossPercentage = totalInvested > 0 ? (profitLoss / totalInvested) * 100 : 0;

    return {
      totalInvested,
      totalCurrentValue,
      profitLoss,
      profitLossPercentage,
    };
  }, [ownedCoins, coinPrices]);

  // Calculate mutual fund portfolio metrics
  const mfPortfolioMetrics: PortfolioMetrics | null = useMemo(() => {
    if (!mfPortfolioData.length) return null;

    let totalInvested = 0;
    let totalCurrentValue = 0;

    mfPortfolioData.forEach((fund) => {
      totalInvested += fund.totalInvested;
      if (fund.currentValue) {
        totalCurrentValue += fund.currentValue;
      }
    });

    const profitLoss = totalCurrentValue - totalInvested;
    const profitLossPercentage = totalInvested > 0 ? (profitLoss / totalInvested) * 100 : 0;

    return {
      totalInvested,
      totalCurrentValue,
      profitLoss,
      profitLossPercentage,
    };
  }, [mfPortfolioData]);

  const refetchPrices = useCallback(async () => {
    await Promise.all([
      refetchCoinPrices(),
      refetchGoldRates(),
      refetchNavHistory(),
      refetchStockQuotes(),
    ]);
  }, [refetchCoinPrices, refetchGoldRates, refetchNavHistory, refetchStockQuotes]);

  const isLoading =
    transactionsLoading ||
    goldTransactionsLoading ||
    mfTransactionsLoading ||
    mfInfoLoading ||
    stockTxLoading;
  const isPricesLoading =
    pricesLoading || goldRatesLoading || navHistoryLoading || stockQuoteLoading;

  return {
    // Data
    ownedCoins,
    ownedMutualFunds,
    goldPortfolioData,
    mfPortfolioData,
    coinPrices,
    cryptoPortfolioMetrics,
    mfPortfolioMetrics,
    ownedStocks,
    stockPrices,

    // Loading states
    isLoading,
    isPricesLoading,

    // Actions
    refetchPrices,
  };
};
