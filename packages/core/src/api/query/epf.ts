import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { EpfAccount, EpfTimelineSummary } from '../../types';

export const EPF_ACCOUNTS_QUERY_KEY = ['epf-account'] as const;
export const EPF_TIMELINE_QUERY_KEY = ['epf-timeline'] as const;

export function useEpfQuery() {
  return useQuery<EpfAccount[]>({
    queryKey: EPF_ACCOUNTS_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/epf/getInfo', method: 'GET' });
      return response.data;
    },
    staleTime: 90 * 60 * 1000, // cache for 90 min
  });
}

export const useEpfTimelineQuery = () => {
  return useQuery<EpfTimelineSummary>({
    queryKey: EPF_TIMELINE_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({ endpoint: '/epf/timeline', method: 'GET' });
      return response.data;
    },
    staleTime: 90 * 60 * 1000, // cache for 90 min
  });
};
