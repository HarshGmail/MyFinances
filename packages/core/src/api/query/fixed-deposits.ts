import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { FixedDeposit } from '../../types';

export const FIXED_DEPOSITS_QUERY_KEY = ['fixed-deposits-fetch'] as const;

export function useFixedDepositsQuery() {
  return useQuery<FixedDeposit[]>({
    queryKey: FIXED_DEPOSITS_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/fixed-deposit/getDeposits', method: 'GET' });
      return response.data;
    },
    staleTime: 120 * 60 * 1000, // Cache for 120 minutes
  });
}
