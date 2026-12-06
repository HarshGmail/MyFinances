import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { CapitalGainsResponse } from '../../types';

export const CAPITAL_GAINS_QUERY_KEY = ['capital-gains'] as const;

export function useCapitalGainsQuery() {
  return useQuery<CapitalGainsResponse>({
    queryKey: CAPITAL_GAINS_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/capital-gains', method: 'GET' });
      return response;
    },
    staleTime: 5 * 60 * 1000,
  });
}
