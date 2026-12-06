'use client';

import { useFixedDepositsQuery } from '@myfinances/core/api';
import {
  useDeleteFixedDepositMutation,
  useFixedDepositMutation,
  useUpdateFixedDepositMutation,
} from '@myfinances/core/api/mutations/fixed-deposits';
import { DepositPage } from '@/components/deposits/DepositPage';
import { FIXED_DEPOSIT_KIND } from '@/components/deposits/depositKinds';

export default function FixedDepositPage() {
  const { data, isLoading, error } = useFixedDepositsQuery();
  const addDeposit = useFixedDepositMutation();
  const updateDeposit = useUpdateFixedDepositMutation();
  const deleteDeposit = useDeleteFixedDepositMutation();

  return (
    <DepositPage
      kind={FIXED_DEPOSIT_KIND}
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
