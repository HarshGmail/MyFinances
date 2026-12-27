import { QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../client';
import {
  STOCK_IDEAS_QUERY_KEY,
  STOCK_IDEA_ACCOUNTABILITY_QUERY_KEY,
  STOCK_IDEA_HISTORY_QUERY_KEY,
  STOCK_TRIGGERS_QUERY_KEY,
  STOCK_WATCHLIST_QUERY_KEY,
} from '../query/stockIdeas';
import type { StockPriceTriggerInput } from '../../types';

function invalidateIdeaQueries(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: STOCK_IDEAS_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: STOCK_IDEA_HISTORY_QUERY_KEY });
  queryClient.invalidateQueries({ queryKey: STOCK_IDEA_ACCOUNTABILITY_QUERY_KEY });
}

function invalidateTriggerQueries(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: STOCK_TRIGGERS_QUERY_KEY });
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

async function createStockTrigger(input: StockPriceTriggerInput) {
  return apiRequest({ endpoint: '/stocks/triggers', method: 'POST', body: input });
}

export function useCreateStockTriggerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createStockTrigger,
    onSuccess: () => invalidateTriggerQueries(queryClient),
  });
}

async function updateStockTrigger({
  id,
  ...patch
}: { id: string } & Partial<StockPriceTriggerInput>) {
  return apiRequest({ endpoint: `/stocks/triggers/${id}`, method: 'PATCH', body: patch });
}

export function useUpdateStockTriggerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateStockTrigger,
    onSuccess: () => invalidateTriggerQueries(queryClient),
  });
}

async function cancelStockTrigger(id: string) {
  return apiRequest({ endpoint: `/stocks/triggers/${id}`, method: 'DELETE' });
}

export function useCancelStockTriggerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cancelStockTrigger,
    onSuccess: () => invalidateTriggerQueries(queryClient),
  });
}

async function acknowledgeStockTrigger(id: string) {
  return apiRequest({ endpoint: `/stocks/triggers/${id}/ack`, method: 'POST' });
}

export function useAcknowledgeStockTriggerMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: acknowledgeStockTrigger,
    onSuccess: () => invalidateTriggerQueries(queryClient),
  });
}
