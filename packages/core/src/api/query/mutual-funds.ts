import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { MutualFundTransaction } from '../../types';

export const MUTUAL_FUND_TRANSACTIONS_QUERY_KEY = ['mutual-fund-transactions'] as const;

export function useMutualFundTransactionsQuery() {
  return useQuery<MutualFundTransaction[]>({
    queryKey: MUTUAL_FUND_TRANSACTIONS_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/mutual-funds/transactions', method: 'GET' });
      return response.data;
    },
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });
}
