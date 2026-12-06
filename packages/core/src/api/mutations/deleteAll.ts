import { QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '../client';
import { CAPITAL_GAINS_QUERY_KEY } from '../query/capitalGains';
import { CRYPTO_PORTFOLIO_QUERY_KEY, CRYPTO_TRANSACTIONS_QUERY_KEY } from '../query/crypto';
import { EPF_ACCOUNTS_QUERY_KEY, EPF_TIMELINE_QUERY_KEY } from '../query/epf';
import {
  EXPENSE_SUMMARY_QUERY_KEY,
  EXPENSES_QUERY_KEY,
  MONTHLY_INVESTMENT_SUMMARY_QUERY_KEY,
} from '../query/expenses';
import {
  EXPENSE_TRANSACTION_NAMES_QUERY_KEY,
  EXPENSE_TRANSACTIONS_QUERY_KEY,
} from '../query/expenseTransactions';
import { FIXED_DEPOSITS_QUERY_KEY } from '../query/fixed-deposits';
import { GOLD_LEASES_QUERY_KEY, GOLD_TRANSACTIONS_QUERY_KEY } from '../query/gold';
import { MUTUAL_FUND_TRANSACTIONS_QUERY_KEY } from '../query/mutual-funds';
import { RECURRING_DEPOSITS_QUERY_KEY } from '../query/recurring-deposits';
import {
  PORTFOLIO_ANALYTICS_QUERY_KEY,
  STOCK_TRANSACTIONS_QUERY_KEY,
  STOCKS_PORTFOLIO_QUERY_KEY,
} from '../query/stocks';

export const DELETE_ALL_INVALIDATES = {
  stocks: [
    STOCK_TRANSACTIONS_QUERY_KEY,
    STOCKS_PORTFOLIO_QUERY_KEY,
    PORTFOLIO_ANALYTICS_QUERY_KEY,
    CAPITAL_GAINS_QUERY_KEY,
    MONTHLY_INVESTMENT_SUMMARY_QUERY_KEY,
  ],
  gold: [
    GOLD_TRANSACTIONS_QUERY_KEY,
    GOLD_LEASES_QUERY_KEY,
    CAPITAL_GAINS_QUERY_KEY,
    MONTHLY_INVESTMENT_SUMMARY_QUERY_KEY,
  ],
  crypto: [
    CRYPTO_TRANSACTIONS_QUERY_KEY,
    CRYPTO_PORTFOLIO_QUERY_KEY,
    CAPITAL_GAINS_QUERY_KEY,
    MONTHLY_INVESTMENT_SUMMARY_QUERY_KEY,
  ],
  mutualFunds: [
    MUTUAL_FUND_TRANSACTIONS_QUERY_KEY,
    CAPITAL_GAINS_QUERY_KEY,
    MONTHLY_INVESTMENT_SUMMARY_QUERY_KEY,
  ],
  expenses: [EXPENSES_QUERY_KEY, EXPENSE_SUMMARY_QUERY_KEY],
  expenseTransactions: [EXPENSE_TRANSACTIONS_QUERY_KEY, EXPENSE_TRANSACTION_NAMES_QUERY_KEY],
  epf: [EPF_ACCOUNTS_QUERY_KEY, EPF_TIMELINE_QUERY_KEY],
  fixedDeposits: [FIXED_DEPOSITS_QUERY_KEY],
  recurringDeposits: [RECURRING_DEPOSITS_QUERY_KEY, MONTHLY_INVESTMENT_SUMMARY_QUERY_KEY],
} satisfies Record<string, readonly QueryKey[]>;

type DeletableDomain = keyof typeof DELETE_ALL_INVALIDATES;

const DELETE_ALL_ENDPOINTS: Record<DeletableDomain, string> = {
  stocks: '/stocks/all',
  gold: '/gold/all',
  crypto: '/crypto/all',
  mutualFunds: '/mutual-funds/all',
  expenses: '/expenses/all',
  expenseTransactions: '/expense-transactions/all',
  epf: '/epf/all',
  fixedDeposits: '/fixed-deposit/all',
  recurringDeposits: '/recurring-deposit/all',
};

function useDeleteAllMutation(domain: DeletableDomain) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest({ endpoint: DELETE_ALL_ENDPOINTS[domain], method: 'DELETE' }),
    onSuccess: () =>
      Promise.all(
        DELETE_ALL_INVALIDATES[domain].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey })
        )
      ),
  });
}

export function useDeleteAllStocksMutation() {
  return useDeleteAllMutation('stocks');
}

export function useDeleteAllGoldMutation() {
  return useDeleteAllMutation('gold');
}

export function useDeleteAllCryptoMutation() {
  return useDeleteAllMutation('crypto');
}

export function useDeleteAllMutualFundsMutation() {
  return useDeleteAllMutation('mutualFunds');
}

export function useDeleteAllExpensesMutation() {
  return useDeleteAllMutation('expenses');
}

export function useDeleteAllExpenseTransactionsMutation() {
  return useDeleteAllMutation('expenseTransactions');
}

export function useDeleteAllEpfMutation() {
  return useDeleteAllMutation('epf');
}

export function useDeleteAllFixedDepositsMutation() {
  return useDeleteAllMutation('fixedDeposits');
}

export function useDeleteAllRecurringDepositsMutation() {
  return useDeleteAllMutation('recurringDeposits');
}
