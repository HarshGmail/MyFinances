import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../client';
import {
  StockAccountabilitySummary,
  StockIdeaHistoryResponse,
  StockIdeaStyle,
  StockIdeasResponse,
  StockPriceTrigger,
  StockWatchlistEntry,
} from '../../types';

export const STOCK_WATCHLIST_QUERY_KEY = ['stock-watchlist'] as const;
export const STOCK_IDEAS_QUERY_KEY = ['stock-ideas'] as const;
export const STOCK_IDEA_HISTORY_QUERY_KEY = ['stock-idea-history'] as const;
export const STOCK_IDEA_ACCOUNTABILITY_QUERY_KEY = ['stock-idea-accountability'] as const;
export const STOCK_TRIGGERS_QUERY_KEY = ['stock-triggers'] as const;

const RUNNING_POLL_MS = 5000;
const FIRING_TRIGGER_POLL_MS = 15 * 1000;

export function useStockWatchlistQuery() {
  return useQuery<StockWatchlistEntry[]>({
    queryKey: STOCK_WATCHLIST_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/stocks/watchlist', method: 'GET' });
      return response.data.symbols;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useStockIdeasQuery(style?: StockIdeaStyle) {
  return useQuery<StockIdeasResponse>({
    queryKey: [...STOCK_IDEAS_QUERY_KEY, style ?? 'all'],
    queryFn: async () => {
      const query = style ? `?style=${style}` : '';
      const response = await apiRequest({ endpoint: `/stocks/ideas${query}`, method: 'GET' });
      return response.data;
    },
    staleTime: 60 * 1000,
    refetchInterval: (query) => (query.state.data?.isRunning ? RUNNING_POLL_MS : false),
  });
}

export function useStockIdeaHistoryQuery() {
  return useQuery<StockIdeaHistoryResponse>({
    queryKey: STOCK_IDEA_HISTORY_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/stocks/ideas/history', method: 'GET' });
      return response.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useStockTriggersQuery() {
  return useQuery<StockPriceTrigger[]>({
    queryKey: STOCK_TRIGGERS_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/stocks/triggers', method: 'GET' });
      return response.data;
    },
    staleTime: 60 * 1000,
    refetchInterval: (query) =>
      query.state.data?.some((trigger) => trigger.status === 'firing')
        ? FIRING_TRIGGER_POLL_MS
        : false,
  });
}

export function useStockAccountabilityQuery() {
  return useQuery<StockAccountabilitySummary>({
    queryKey: STOCK_IDEA_ACCOUNTABILITY_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({
        endpoint: '/stocks/ideas/accountability',
        method: 'GET',
      });
      return response.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}
