import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { GoldLeasesResponse, GoldTransaction, SafeGoldRatesResponse } from '../../types';

export const GOLD_TRANSACTIONS_QUERY_KEY = ['goldTransactions'] as const;
export const GOLD_LEASES_QUERY_KEY = ['goldLeases'] as const;

export function useGoldTransactionsQuery() {
  return useQuery<GoldTransaction[]>({
    queryKey: GOLD_TRANSACTIONS_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/gold/transactions', method: 'GET' });
      return response.data;
    },
    staleTime: 5 * 60 * 1000, // Uncomment to cache for 5 minutes
  });
}

export function useGoldLeasesQuery() {
  return useQuery<GoldLeasesResponse>({
    queryKey: GOLD_LEASES_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/gold/leases', method: 'GET' });
      return response.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

const SAFE_GOLD_RATES_KEY = 'safe-gold-rates';
const RECENT_RATES_SCOPE = 'recent';
const GOLD_RATE_REFETCH_MS = 5 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_RECENT_LOOKBACK_DAYS = 7;

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function fetchSafeGoldRates(startDate: string, endDate: string): Promise<SafeGoldRatesResponse> {
  const params = new URLSearchParams({ startDate, endDate });
  return apiRequest({
    endpoint: `/gold/safe-gold-rates?${params.toString()}`,
    method: 'GET',
  });
}

export function useSafeGoldRatesQuery({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) {
  return useQuery<SafeGoldRatesResponse>({
    queryKey: [SAFE_GOLD_RATES_KEY, startDate, endDate],
    queryFn: () => fetchSafeGoldRates(startDate, endDate),
    refetchInterval: GOLD_RATE_REFETCH_MS,
    refetchIntervalInBackground: true,
  });
}

export function useRecentSafeGoldRatesQuery(lookbackDays = DEFAULT_RECENT_LOOKBACK_DAYS) {
  return useQuery<SafeGoldRatesResponse>({
    queryKey: [SAFE_GOLD_RATES_KEY, RECENT_RATES_SCOPE, lookbackDays],
    queryFn: () => {
      const now = Date.now();
      return fetchSafeGoldRates(
        isoDay(new Date(now - lookbackDays * MS_PER_DAY)),
        isoDay(new Date(now))
      );
    },
    refetchInterval: GOLD_RATE_REFETCH_MS,
    refetchIntervalInBackground: true,
  });
}
