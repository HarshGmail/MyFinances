import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { ExpenseTransaction } from '../../types';

export const EXPENSE_TRANSACTIONS_QUERY_KEY = ['expenseTransactions'] as const;
export const EXPENSE_TRANSACTION_NAMES_QUERY_KEY = ['expenseTransactionNames'] as const;

export function useExpenseTransactionsQuery(startDate?: string, endDate?: string) {
  return useQuery<ExpenseTransaction[]>({
    queryKey: [...EXPENSE_TRANSACTIONS_QUERY_KEY, startDate, endDate],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const query = params.toString() ? `?${params.toString()}` : '';
      const response = await apiRequest({
        endpoint: `/expense-transactions${query}`,
        method: 'GET',
      });
      return response.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useExpenseTransactionNamesQuery() {
  return useQuery<string[]>({
    queryKey: EXPENSE_TRANSACTION_NAMES_QUERY_KEY,
    queryFn: async () => {
      const response = await apiRequest({
        endpoint: '/expense-transactions/names',
        method: 'GET',
      });
      return response.data;
    },
    staleTime: 5 * 60 * 1000,
  });
}
