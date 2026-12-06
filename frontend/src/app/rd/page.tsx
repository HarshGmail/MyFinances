'use client';

import { useRecurringDepositsQuery } from '@myfinances/core/api';
import {
  useDeleteRecurringDepositMutation,
  useRecurringDepositMutation,
  useUpdateRecurringDepositMutation,
} from '@myfinances/core/api/mutations/recurring-deposits';
import { DepositPage } from '@/components/deposits/DepositPage';
import { RECURRING_DEPOSIT_KIND } from '@/components/deposits/depositKinds';

export default function RecurringDepositPage() {
  const { data, isLoading, error } = useRecurringDepositsQuery();
  const addDeposit = useRecurringDepositMutation();
  const updateDeposit = useUpdateRecurringDepositMutation();
  const deleteDeposit = useDeleteRecurringDepositMutation();

  return (
    <DepositPage
      kind={RECURRING_DEPOSIT_KIND}
      deposits={data}
      isLoading={isLoading}
      hasError={Boolean(error)}
      actions={{
        add: addDeposit.mutateAsync,
        update: (id, payload) => updateDeposit.mutateAsync({ id, data: payload }),
        remove: deleteDeposit.mutateAsync,
        isSaving: addDeposit.isPending || updateDeposit.isPending,
        isDeleting: deleteDeposit.isPending,
      }}
    />
  );
}
