import { useMemo } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { useSafeGoldRatesQuery, useGoldTransactionsQuery } from '@myfinances/core/api';
import { useCapitalGainsQuery } from '@myfinances/core/api/query/capitalGains';
import { getPastDate, getTimeframes } from '@myfinances/core/calc/chartHelpers';
import Highcharts from 'highcharts';
import { useUrlState } from '@/utils/useUrlState';
import { computeUnrealizedGains } from '@myfinances/core/calc/unrealizedGains';
import {
  computeGoldStats,
  getGoldCategory,
  isLeaseCategory,
} from '@myfinances/core/calc/goldCategories';

const GOLD_HOLDING_KEY = 'gold';

export function useGoldPortfolioData() {
  const { theme } = useAppStore();
  const TIMEFRAMES = getTimeframes();
  const TIMEFRAME_LABELS = useMemo(() => TIMEFRAMES.map((t) => t.label), [TIMEFRAMES]);
  const [timeframe, setTimeframe] = useUrlState('tf', TIMEFRAMES[1].label, TIMEFRAME_LABELS);

  const endDate = new Date().toISOString().slice(0, 10);
  const fiveYearsAgo = new Date();
  fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);
  const startDate = fiveYearsAgo.toISOString().slice(0, 10);

  const selectedTimeframe = TIMEFRAMES.find((tf) => tf.label === timeframe) || TIMEFRAMES[1];
  const timeframeStartDate = getPastDate(selectedTimeframe.days, 'ymd');

  const { data, isLoading: ratesLoading, error } = useSafeGoldRatesQuery({ startDate, endDate });
  const { data: transactions, isLoading: transactionsLoading } = useGoldTransactionsQuery();
  const { data: cgData, isLoading: cgLoading } = useCapitalGainsQuery();

  const filteredRates = useMemo(() => {
    if (!data?.data) return [];
    const cutoff = Date.parse(timeframeStartDate);
    return data.data.filter((d) => Date.parse(d.date) >= cutoff);
  }, [data, timeframeStartDate]);

  const goldStats = useMemo(() => {
    if (!transactions || !filteredRates.length) return null;
    return computeGoldStats(transactions, parseFloat(filteredRates[filteredRates.length - 1].rate));
  }, [transactions, filteredRates]);

  const goldUnrealized = useMemo(() => {
    const livePrice = goldStats?.currentPrice ?? 0;
    const lots = (cgData?.byAsset?.gold?.currentLots ?? []).map((lot) => ({
      key: GOLD_HOLDING_KEY,
      units: lot.grams,
      costPerUnit: lot.costPerGram,
      holdingDays: lot.holdingDays,
    }));
    return computeUnrealizedGains(lots, new Map([[GOLD_HOLDING_KEY, livePrice]]), 'gold').totals;
  }, [cgData, goldStats]);

  const transactionPlotLines = useMemo(() => {
    if (!transactions?.length) return [];
    const cutoff = Date.parse(timeframeStartDate);
    const inr = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    });

    return transactions
      .filter((tx) => !isLeaseCategory(getGoldCategory(tx)))
      .map((tx) => {
        const tMs = Date.parse(tx.date);
        if (Number.isNaN(tMs) || tMs < cutoff) return null;
        const isCredit = tx.type === 'credit';
        const color = isCredit ? '#16a34a' : '#dc2626';
        const qty = typeof tx.quantity === 'number' ? ` • ${Number(tx.quantity).toFixed(2)}g` : '';
        const labelText = `${isCredit ? '+' : '-'} ${inr.format(tx.amount)}${qty}`;
        const opt: Highcharts.XAxisPlotLinesOptions = {
          value: tMs,
          color,
          width: 1,
          dashStyle: 'ShortDash',
          zIndex: 5,
          label: {
            text: labelText,
            align: 'left',
            verticalAlign: 'top',
            x: 2,
            y: 12,
            style: {
              color: theme === 'dark' ? '#d1d5db' : '#374151',
              fontSize: '10px',
              fontWeight: '500',
              whiteSpace: 'nowrap',
            },
          },
        };
        return opt;
      })
      .filter((opt): opt is Highcharts.XAxisPlotLinesOptions => Boolean(opt))
      .slice(-30);
  }, [transactions, timeframeStartDate, theme]);

  return {
    theme,
    TIMEFRAMES,
    timeframe,
    setTimeframe,
    data,
    transactions,
    cgData,
    cgLoading,
    filteredRates,
    goldStats,
    goldUnrealized,
    transactionPlotLines,
    isLoading: ratesLoading || transactionsLoading,
    error,
  };
}
