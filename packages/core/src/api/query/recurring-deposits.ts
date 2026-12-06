import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { RecurringDeposit } from '../../types';

export const RECURRING_DEPOSITS_QUERY_KEY = ['recurring-deposits-fetch'] as const;

export function useRecurringDepositsQuery() {
  return useQuery<RecurringDeposit[]>({
    queryKey: RECURRING_DEPOSITS_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({
        endpoint: '/recurring-deposit/getDeposits',
        method: 'GET',
      });
      return response.data;
    },
    staleTime: 120 * 60 * 1000, // Cache for 120 minutes
  });
}
