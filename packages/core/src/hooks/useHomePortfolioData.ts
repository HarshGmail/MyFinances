import { useMemo } from 'react';
import {
  useMutualFundTransactionsQuery,
  useRecentSafeGoldRatesQuery,
  useGoldTransactionsQuery,
  useCryptoTransactionsQuery,
  useCryptoCoinPricesQuery,
  useMutualFundInfoFetchQuery,
  useMfapiLatestNavQuery,
  useEpfQuery,
  useEpfTimelineQuery,
  useFixedDepositsQuery,
  useRecurringDepositsQuery,
} from '../api';
import { useStocksPortfolioQuery } from '../api/query/stocks';
import { useCapitalGainsQuery } from '../api/query/capitalGains';
import xirr, { XirrTransaction as XirrCashFlow } from '../calc/xirr';
import { cagr, firstTransactionDate, earliestDate } from '../calc/cagr';
import {
  calcMFPortfolio,
  calcEPFPortfolio,
  epfContributionFlows,
  pricedFundTransactions,
  summariseMfRows,
} from '../calc/portfolioCalculations';
import { buildAIInsightPrompt } from '../calc/aiCopy';
import {
  goldCashFlow,
  goldCostBasis,
  latestGoldRate,
  totalGoldGrams,
} from '../calc/goldCategories';
import {
  groupCryptoHoldings,
  heldCoinSymbols,
  pricedCryptoTransactions,
  summariseCryptoPositions,
  valueCryptoHoldings,
} from '../calc/cryptoHoldings';
import {
  recurringDepositInstallments,
  summariseFixedDeposits,
  summariseRecurringDeposits,
} from '../calc/deposits';
import { buildPriceAvailability, DataFeed, isFeedSettled, isFeedUnavailable } from './dataFeeds';

const PERCENT = 100;
const MONTHS_PER_YEAR = 12;
const GOLD_HOLDING_LABEL = 'Gold';

interface CashTransaction {
  type: 'credit' | 'debit';
  amount: number;
  date: string | Date;
}

function toXirrFlow(tx: CashTransaction): XirrCashFlow {
  return { amount: tx.type === 'credit' ? -tx.amount : tx.amount, when: new Date(tx.date) };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function percentOf(profitLoss: number, invested: number): number {
  return invested > 0 ? (profitLoss / invested) * PERCENT : 0;
}

function assetSummary(invested: number, currentValue: number) {
  const profitLoss = currentValue - invested;
  return {
    invested,
    currentValue,
    profitLoss,
    profitLossPercentage: percentOf(profitLoss, invested),
  };
}

function xirrPercent(cashFlows: XirrCashFlow[], currentValue: number): number | null {
  const flows =
    currentValue > 0 ? [...cashFlows, { amount: currentValue, when: new Date() }] : cashFlows;
  try {
    return flows.length > 1 ? xirr(flows) * PERCENT : null;
  } catch {
    return null;
  }
}

export function useHomePortfolioData(userName: string | null | undefined) {
  const capitalGainsQuery = useCapitalGainsQuery();
  const stocksPortfolioQuery = useStocksPortfolioQuery();
  const mfTransactionsQuery = useMutualFundTransactionsQuery();
  const mfInfoQuery = useMutualFundInfoFetchQuery();
  const goldTransactionsQuery = useGoldTransactionsQuery();
  const cryptoTransactionsQuery = useCryptoTransactionsQuery();
  const epfQuery = useEpfQuery();
  const epfTimelineQuery = useEpfTimelineQuery();
  const fdQuery = useFixedDepositsQuery();
  const rdQuery = useRecurringDepositsQuery();

  const { data: cgData } = capitalGainsQuery;
  const { data: stocksPortfolioData } = stocksPortfolioQuery;
  const { data: mutualFundsTransactionsData } = mfTransactionsQuery;
  const { data: mfInfoData } = mfInfoQuery;
  const { data: goldTransactions } = goldTransactionsQuery;
  const { data: cryptoTransactions } = cryptoTransactionsQuery;
  const { data: epfData } = epfQuery;
  const { data: epfTimelineData } = epfTimelineQuery;
  const { data: fdData } = fdQuery;
  const { data: rdData } = rdQuery;

  const stockPortfolioData = useMemo(
    () => stocksPortfolioData?.portfolio ?? [],
    [stocksPortfolioData?.portfolio]
  );
  const stockTransactions = useMemo(
    () => stocksPortfolioData?.transactions,
    [stocksPortfolioData?.transactions]
  );

  const unpricedStockNames = useMemo(
    () =>
      stockPortfolioData
        .filter((stock) => stock.numOfShares > 0 && !stock.isDataAvailable)
        .map((stock) => stock.stockName),
    [stockPortfolioData]
  );

  const pricedStocks = useMemo(() => {
    const unpriced = new Set(unpricedStockNames);
    return stockPortfolioData.filter((stock) => !unpriced.has(stock.stockName));
  }, [stockPortfolioData, unpricedStockNames]);

  const stockFlows = useMemo(() => {
    const unpriced = new Set(unpricedStockNames);
    return (stockTransactions ?? []).filter((tx) => !unpriced.has(tx.stockName)).map(toXirrFlow);
  }, [stockTransactions, unpricedStockNames]);

  // ===== MUTUAL FUNDS =====
  const schemeNumbers = useMemo(() => {
    if (!mfInfoData) return [];
    return Array.from(new Set(mfInfoData.map((info) => info.schemeNumber)));
  }, [mfInfoData]);

  const navHistoryQuery = useMfapiLatestNavQuery(schemeNumbers);
  const { data: navHistoryBatch } = navHistoryQuery;

  const navDataMap = useMemo(() => {
    const map: Record<string, { nav: number; navDate: string } | null> = {};
    schemeNumbers.forEach((schemeNumber) => {
      const navData = navHistoryBatch?.[schemeNumber];
      map[schemeNumber] = navData?.data?.length
        ? { nav: parseFloat(navData.data[0].nav), navDate: navData.data[0].date }
        : null;
    });
    return map;
  }, [schemeNumbers, navHistoryBatch]);

  const mfPortfolioData = useMemo(() => {
    if (!mutualFundsTransactionsData || !mfInfoData) return [];
    return calcMFPortfolio(mutualFundsTransactionsData, mfInfoData, navDataMap).fundData;
  }, [mfInfoData, mutualFundsTransactionsData, navDataMap]);

  const mfSummary = useMemo(
    () => summariseMfRows(mfPortfolioData, mutualFundsTransactionsData ?? []),
    [mfPortfolioData, mutualFundsTransactionsData]
  );

  const mfFlows = useMemo(
    () =>
      pricedFundTransactions(mutualFundsTransactionsData ?? [], mfSummary.unpricedFunds).map(
        toXirrFlow
      ),
    [mutualFundsTransactionsData, mfSummary.unpricedFunds]
  );

  // ===== GOLD =====
  const goldRatesQuery = useRecentSafeGoldRatesQuery();
  const { data: goldRatesData } = goldRatesQuery;
  const currentGoldRate = useMemo(() => latestGoldRate(goldRatesData?.data), [goldRatesData]);

  const goldPortfolioData = useMemo(() => {
    if (!goldTransactions) return [];
    const totalGold = totalGoldGrams(goldTransactions);
    const totalInvested = goldCostBasis(goldTransactions);
    const isPriceAvailable = currentGoldRate !== null || totalGold <= 0;
    const currentValue = totalGold * (currentGoldRate ?? 0);
    const profitLoss = isPriceAvailable ? currentValue - totalInvested : 0;
    return [
      {
        totalGold,
        totalInvested,
        currentValue,
        profitLoss,
        profitLossPercentage: percentOf(profitLoss, totalInvested),
        currentGoldRate: currentGoldRate ?? 0,
        isPriceAvailable,
      },
    ];
  }, [goldTransactions, currentGoldRate]);

  const isGoldPriced = goldPortfolioData[0]?.isPriceAvailable ?? true;

  const goldFlows = useMemo<XirrCashFlow[]>(
    () =>
      isGoldPriced
        ? (goldTransactions ?? [])
            .map((tx) => ({ amount: goldCashFlow(tx), when: new Date(tx.date) }))
            .filter((flow) => flow.amount !== 0)
        : [],
    [goldTransactions, isGoldPriced]
  );

  // ===== CRYPTO =====
  const cryptoInvestedMap = useMemo(
    () => (cryptoTransactions ? groupCryptoHoldings(cryptoTransactions) : {}),
    [cryptoTransactions]
  );

  const validCoins = useMemo(() => heldCoinSymbols(cryptoInvestedMap), [cryptoInvestedMap]);

  const coinPricesQuery = useCryptoCoinPricesQuery(validCoins);
  const { data: coinPrices } = coinPricesQuery;

  const cryptoPortfolioData = useMemo(
    () => valueCryptoHoldings(cryptoInvestedMap, coinPrices?.data ?? {}),
    [coinPrices, cryptoInvestedMap]
  );

  const cryptoSummary = useMemo(
    () => summariseCryptoPositions(cryptoPortfolioData, cryptoTransactions ?? []),
    [cryptoPortfolioData, cryptoTransactions]
  );

  const cryptoFlows = useMemo(
    () =>
      pricedCryptoTransactions(cryptoTransactions ?? [], cryptoSummary.unpricedSymbols).map(
        toXirrFlow
      ),
    [cryptoTransactions, cryptoSummary.unpricedSymbols]
  );

  // ===== EPF =====
  const epfPortfolioData = useMemo(() => {
    const monthlyContribution = epfData?.length ? (epfData.at(-1)?.epfAmount ?? 0) : 0;
    const base = {
      invested: 0,
      currentValue: 0,
      profitLoss: 0,
      profitLossPercentage: 0,
      monthlyContribution,
      annualContribution: monthlyContribution * MONTHS_PER_YEAR,
    };
    if (!epfTimelineData) return base;
    return {
      ...calcEPFPortfolio(epfTimelineData),
      monthlyContribution,
      annualContribution: monthlyContribution * MONTHS_PER_YEAR,
    };
  }, [epfTimelineData, epfData]);

  // ===== FD =====
  const fdPortfolioData = useMemo(() => summariseFixedDeposits(fdData ?? []), [fdData]);

  // ===== RD =====
  const rdPortfolioData = useMemo(() => summariseRecurringDeposits(rdData ?? []), [rdData]);

  // ===== PORTFOLIO SUMMARY =====
  const portfolioSummary = useMemo(() => {
    const stocks = assetSummary(
      sum(pricedStocks.map((s) => s.investedAmount)),
      sum(pricedStocks.map((s) => s.currentValuation))
    );
    const mutualFunds = assetSummary(mfSummary.invested, mfSummary.currentValue);
    const gold = isGoldPriced
      ? assetSummary(
          sum(goldPortfolioData.map((g) => g.totalInvested)),
          sum(goldPortfolioData.map((g) => g.currentValue))
        )
      : assetSummary(0, 0);
    const crypto = assetSummary(cryptoSummary.invested, cryptoSummary.currentValue);
    const classes = [
      stocks,
      mutualFunds,
      gold,
      crypto,
      epfPortfolioData,
      fdPortfolioData,
      rdPortfolioData,
    ];
    const total = assetSummary(
      sum(classes.map((asset) => asset.invested)),
      sum(classes.map((asset) => asset.currentValue))
    );

    return {
      stocks,
      mutualFunds,
      gold,
      crypto,
      epf: epfPortfolioData,
      fd: fdPortfolioData,
      rd: rdPortfolioData,
      total,
    };
  }, [
    pricedStocks,
    mfSummary,
    goldPortfolioData,
    isGoldPriced,
    cryptoSummary,
    epfPortfolioData,
    fdPortfolioData,
    rdPortfolioData,
  ]);

  // ===== XIRR =====
  const stockXirr = useMemo(
    () =>
      stockFlows.length ? xirrPercent(stockFlows, portfolioSummary.stocks.currentValue) : null,
    [stockFlows, portfolioSummary.stocks.currentValue]
  );

  const mfXirr = mfSummary.xirr;

  const goldXirr = useMemo(
    () => (goldFlows.length ? xirrPercent(goldFlows, portfolioSummary.gold.currentValue) : null),
    [goldFlows, portfolioSummary.gold.currentValue]
  );

  const cryptoXirr = cryptoSummary.xirr;

  const overallXirr = useMemo(() => {
    const flows: XirrCashFlow[] = [...stockFlows, ...mfFlows, ...goldFlows, ...cryptoFlows];
    if (epfTimelineData) {
      epfContributionFlows(epfData ?? []).forEach(({ amount, when }) =>
        flows.push({ amount: -amount, when })
      );
    }
    fdData?.forEach((fd) =>
      flows.push({ amount: -fd.amountInvested, when: new Date(fd.dateOfCreation) })
    );
    rdData?.forEach((rd) =>
      recurringDepositInstallments(rd).forEach((installment) =>
        flows.push({ amount: -installment.amount, when: installment.date })
      )
    );
    return xirrPercent(flows, portfolioSummary.total.currentValue);
  }, [
    stockFlows,
    mfFlows,
    goldFlows,
    cryptoFlows,
    epfTimelineData,
    epfData,
    fdData,
    rdData,
    portfolioSummary.total.currentValue,
  ]);

  // ===== CAGR =====
  // Naive single-bucket reference shown next to XIRR. Uses cost basis of
  // currently held positions vs. current value over years since first txn.
  const stockFirstDate = useMemo(
    () => firstTransactionDate(stockTransactions ?? []),
    [stockTransactions]
  );
  const mfFirstDate = useMemo(
    () => firstTransactionDate(mutualFundsTransactionsData ?? []),
    [mutualFundsTransactionsData]
  );
  const goldFirstDate = useMemo(
    () => firstTransactionDate(goldTransactions ?? []),
    [goldTransactions]
  );
  const cryptoFirstDate = useMemo(
    () => firstTransactionDate(cryptoTransactions ?? []),
    [cryptoTransactions]
  );

  const toPct = (r: number | null) => (r === null ? null : r * 100);

  const stockCagr = useMemo(
    () =>
      stockFirstDate
        ? toPct(
            cagr({
              netInvested: portfolioSummary.stocks.invested,
              currentValue: portfolioSummary.stocks.currentValue,
              startDate: stockFirstDate,
            })
          )
        : null,
    [stockFirstDate, portfolioSummary.stocks.invested, portfolioSummary.stocks.currentValue]
  );

  const mfCagr = useMemo(
    () =>
      mfFirstDate
        ? toPct(
            cagr({
              netInvested: portfolioSummary.mutualFunds.invested,
              currentValue: portfolioSummary.mutualFunds.currentValue,
              startDate: mfFirstDate,
            })
          )
        : null,
    [mfFirstDate, portfolioSummary.mutualFunds.invested, portfolioSummary.mutualFunds.currentValue]
  );

  const goldCagr = useMemo(
    () =>
      goldFirstDate
        ? toPct(
            cagr({
              netInvested: portfolioSummary.gold.invested,
              currentValue: portfolioSummary.gold.currentValue,
              startDate: goldFirstDate,
            })
          )
        : null,
    [goldFirstDate, portfolioSummary.gold.invested, portfolioSummary.gold.currentValue]
  );

  const cryptoCagr = useMemo(
    () =>
      cryptoFirstDate
        ? toPct(
            cagr({
              netInvested: portfolioSummary.crypto.invested,
              currentValue: portfolioSummary.crypto.currentValue,
              startDate: cryptoFirstDate,
            })
          )
        : null,
    [cryptoFirstDate, portfolioSummary.crypto.invested, portfolioSummary.crypto.currentValue]
  );

  const overallCagr = useMemo(() => {
    const start = earliestDate([stockFirstDate, mfFirstDate, goldFirstDate, cryptoFirstDate]);
    if (!start) return null;
    return toPct(
      cagr({
        netInvested: portfolioSummary.total.invested,
        currentValue: portfolioSummary.total.currentValue,
        startDate: start,
      })
    );
  }, [
    stockFirstDate,
    mfFirstDate,
    goldFirstDate,
    cryptoFirstDate,
    portfolioSummary.total.invested,
    portfolioSummary.total.currentValue,
  ]);

  // ===== AI PROMPT =====
  const aiPrompt = useMemo(
    () =>
      buildAIInsightPrompt({
        userName: userName ?? 'Investor',
        asOf: new Date(),
        total: {
          invested: portfolioSummary.total.invested,
          currentValue: portfolioSummary.total.currentValue,
          pnl: portfolioSummary.total.profitLoss,
          pnlPct: portfolioSummary.total.profitLossPercentage,
          xirr: overallXirr,
        },
        stocks: {
          ...portfolioSummary.stocks,
          xirr: stockXirr,
          holdings: stockPortfolioData.map((s) => ({
            name: s.stockName,
            shares: s.numOfShares,
            avgCost: Number(s.avgPrice),
            currentPrice: s.currentPrice,
            currentValue: s.currentValuation,
            invested: s.investedAmount,
            pnl: s.profitLoss,
            pnlPct: s.profitLossPercentage,
            dataOk: s.isDataAvailable,
          })),
        },
        mutualFunds: {
          ...portfolioSummary.mutualFunds,
          xirr: mfXirr,
          holdings: mfPortfolioData.map((f) => ({
            name: f.fundName,
            units: f.totalUnits,
            invested: f.totalInvested,
            currentNav: f.currentNav ?? null,
            currentValue: f.currentValue ?? null,
            pnl: f.profitLoss ?? null,
            pnlPct: f.profitLossPercentage ?? null,
          })),
        },
        gold: {
          ...portfolioSummary.gold,
          xirr: goldXirr,
          currentRatePerGram: goldPortfolioData[0]?.currentGoldRate ?? null,
        },
        crypto: {
          ...portfolioSummary.crypto,
          xirr: cryptoXirr,
          coins: cryptoPortfolioData
            .filter((c) => c.isPriceAvailable)
            .map((c) => ({
              name: c.coinName,
              symbol: c.currency,
              units: c.balance,
              invested: c.investedAmount,
              currentPrice: c.currentPrice,
              currentValue: c.currentValue,
              pnl: c.profitLoss,
              pnlPct: c.profitLossPercentage,
            })),
        },
        epf: {
          invested: portfolioSummary.epf.invested,
          currentValue: portfolioSummary.epf.currentValue,
          monthlyContribution: portfolioSummary.epf.monthlyContribution,
          annualContribution: portfolioSummary.epf.annualContribution,
        },
        fd: {
          invested: portfolioSummary.fd.invested,
          currentValue: portfolioSummary.fd.currentValue,
          pnl: portfolioSummary.fd.profitLoss,
          pnlPct: portfolioSummary.fd.profitLossPercentage,
          list: fdData ?? [],
        },
        rd: {
          invested: portfolioSummary.rd.invested,
          currentValue: portfolioSummary.rd.currentValue,
          pnl: portfolioSummary.rd.profitLoss,
          pnlPct: portfolioSummary.rd.profitLossPercentage,
          list: rdData ?? [],
        },
      }),
    [
      userName,
      portfolioSummary,
      stockPortfolioData,
      mfPortfolioData,
      goldPortfolioData,
      cryptoPortfolioData,
      fdData,
      rdData,
      stockXirr,
      mfXirr,
      goldXirr,
      cryptoXirr,
      overallXirr,
    ]
  );

  // ===== CHART DATA =====
  const polarCategories = ['Stocks', 'Mutual Funds', 'Gold', 'Crypto', 'EPF', 'FD', 'RD'];
  const investedData = [
    portfolioSummary.stocks.invested,
    portfolioSummary.mutualFunds.invested,
    portfolioSummary.gold.invested,
    portfolioSummary.crypto.invested,
    portfolioSummary.epf.invested,
    portfolioSummary.fd.invested,
    portfolioSummary.rd.invested,
  ];
  const currentValueData = [
    portfolioSummary.stocks.currentValue,
    portfolioSummary.mutualFunds.currentValue,
    portfolioSummary.gold.currentValue,
    portfolioSummary.crypto.currentValue,
    portfolioSummary.epf.currentValue,
    portfolioSummary.fd.currentValue,
    portfolioSummary.rd.currentValue,
  ];

  const dashboardQueries = [
    capitalGainsQuery,
    stocksPortfolioQuery,
    mfTransactionsQuery,
    mfInfoQuery,
    navHistoryQuery,
    goldTransactionsQuery,
    goldRatesQuery,
    cryptoTransactionsQuery,
    coinPricesQuery,
    epfQuery,
    epfTimelineQuery,
    fdQuery,
    rdQuery,
  ];

  const navFeed: DataFeed = {
    label: 'Mutual fund NAVs',
    query: navHistoryQuery,
    needed: schemeNumbers.length > 0,
  };
  const goldRateFeed: DataFeed = {
    label: 'Gold rate',
    query: goldRatesQuery,
    needed: !!goldTransactions?.length,
  };
  const coinPriceFeed: DataFeed = {
    label: 'Crypto prices',
    query: coinPricesQuery,
    needed: validCoins.length > 0,
  };
  const dataFeeds: DataFeed[] = [
    { label: 'Stocks', query: stocksPortfolioQuery },
    { label: 'Mutual funds', query: mfTransactionsQuery },
    { label: 'Mutual fund list', query: mfInfoQuery },
    navFeed,
    { label: 'Gold', query: goldTransactionsQuery },
    goldRateFeed,
    { label: 'Crypto', query: cryptoTransactionsQuery },
    coinPriceFeed,
    { label: 'EPF', query: epfQuery },
    { label: 'EPF balance', query: epfTimelineQuery },
    { label: 'Fixed deposits', query: fdQuery },
    { label: 'Recurring deposits', query: rdQuery },
  ];

  const unpricedHoldings = [
    ...unpricedStockNames,
    ...(isFeedUnavailable(navFeed) ? [] : mfSummary.unpricedFunds),
    ...(isGoldPriced || isFeedUnavailable(goldRateFeed) ? [] : [GOLD_HOLDING_LABEL]),
    ...(isFeedUnavailable(coinPriceFeed) ? [] : cryptoSummary.unpricedSymbols),
  ];
  const pricesToRetry = [
    ...(unpricedStockNames.length ? [stocksPortfolioQuery] : []),
    ...(mfSummary.unpricedFunds.length ? [navHistoryQuery] : []),
    ...(isGoldPriced ? [] : [goldRatesQuery]),
    ...(cryptoSummary.unpricedSymbols.length ? [coinPricesQuery] : []),
  ];
  const priceAvailability = buildPriceAvailability(dataFeeds, unpricedHoldings, pricesToRetry);

  const isInitialLoad = !dataFeeds.every(isFeedSettled);

  const isRefreshing = dashboardQueries.some((query) => query.isFetching);

  const updateTimestamps = dashboardQueries
    .map((query) => query.dataUpdatedAt)
    .filter((timestamp) => timestamp > 0);
  const lastUpdatedAt = updateTimestamps.length ? Math.min(...updateTimestamps) : null;

  return {
    userName,
    cgData,
    stockPortfolioData,
    stockTransactions,
    mfPortfolioData,
    goldPortfolioData,
    cryptoPortfolioData,
    epfData,
    epfPortfolioData,
    fdData,
    rdData,
    portfolioSummary,
    stockXirr,
    mfXirr,
    goldXirr,
    cryptoXirr,
    overallXirr,
    stockCagr,
    mfCagr,
    goldCagr,
    cryptoCagr,
    overallCagr,
    polarCategories,
    investedData,
    currentValueData,
    isInitialLoad,
    isRefreshing,
    lastUpdatedAt,
    aiPrompt,
    priceAvailability,
  };
}
