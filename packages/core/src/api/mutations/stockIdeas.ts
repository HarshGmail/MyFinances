import { QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../client';
import {
  STOCK_IDEAS_QUERY_KEY,
  STOCK_IDEA_ACCOUNTABILITY_QUERY_KEY,
  STOCK_IDEA_HISTORY_QUERY_KEY,
  STOCK_WATCHLIST_QUERY_KEY,
} from '../query/stockIdeas';

function invalidateIdeaQueries(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: STOCK_IDEAS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: STOCK_IDEA_HISTORY_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: STOCK_IDEA_ACCOUNTABILITY_QUERY_KEY });
}

async function saveStockWatchlist(symbols: string[]) {
  return apiRequest({ endpoint: '/stocks/watchlist', method: 'PUT', body: { symbols } });
}

export function useSaveStockWatchlistMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveStockWatchlist,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STOCK_WATCHLIST_QUERY_KEY });
    },
  });
}

async function refreshStockIdeas() {
  return apiRequest({ endpoint: '/stocks/ideas/refresh', method: 'POST' });
}

export function useRefreshStockIdeasMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: refreshStockIdeas,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STOCK_IDEAS_QUERY_KEY });
    },
  });
}

async function linkIdeaTransaction({
  ideaId,
  transactionId,
}: {
  ideaId: string;
  transactionId: string;
}) {
  return apiRequest({
    endpoint: `/stocks/ideas/${ideaId}/taken`,
    method: 'POST',
    body: { transactionId },
  });
}

export function useLinkStockIdeaTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: linkIdeaTransaction,
    onSuccess: () => invalidateIdeaQueries(queryClient),
  });
}

async function unlinkIdeaTransaction({
  ideaId,
  transactionId,
}: {
  ideaId: string;
  transactionId: string;
}) {
  return apiRequest({
    endpoint: `/stocks/ideas/${ideaId}/taken/${transactionId}`,
    method: 'DELETE',
  });
}

export function useUnlinkStockIdeaTransactionMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: unlinkIdeaTransaction,
    onSuccess: () => invalidateIdeaQueries(queryClient),
  });
}
