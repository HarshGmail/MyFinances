'use client';

import { useMemo, useState } from 'react';
import type { FieldValues } from 'react-hook-form';
import { toast } from 'sonner';
import { DepositAccountsDrawer } from './DepositAccountsDrawer';
import { DepositDetailsTable } from './DepositDetailsTable';
import { DepositFormDialog } from './DepositFormDialog';
import { DepositPageSkeleton } from './DepositPageSkeleton';
import { DepositSummaryCards } from './DepositSummaryCards';
import { DepositTimelineChart } from './DepositTimelineChart';
import { DeleteDepositDialog } from './DeleteDepositDialog';
import { DepositKind, DepositRow } from './depositKinds';

const DRAWER_CLOSE_DELAY_MS = 150;
const NEW_DEPOSIT_FORM_KEY = 'new';

export interface DepositActions<TPayload> {
  add: (payload: TPayload) => Promise<unknown>;
  update: (id: string, payload: TPayload) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  isSaving: boolean;
  isDeleting: boolean;
}

interface DepositPageProps<
  TDeposit extends { _id: string },
  TValues extends FieldValues,
  TPayload,
> {
  kind: DepositKind<TDeposit, TValues, TPayload>;
  deposits: TDeposit[] | undefined;
  isLoading: boolean;
  hasError: boolean;
  actions: DepositActions<TPayload>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'An unknown error occurred';
}

export function DepositPage<
  TDeposit extends { _id: string },
  TValues extends FieldValues,
  TPayload,
>({ kind, deposits, isLoading, hasError, actions }: DepositPageProps<TDeposit, TValues, TPayload>) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formSession, setFormSession] = useState(0);
  const [deletingRow, setDeletingRow] = useState<DepositRow | null>(null);

  const rows = useMemo(() => {
    const now = new Date();
    return (deposits ?? []).map((deposit) => kind.toRow(deposit, now));
  }, [deposits, kind]);

  const editingDeposit = deposits?.find((deposit) => deposit._id === editingId) ?? null;

  const openForm = (depositId: string | null) => {
    setEditingId(depositId);
    setFormSession((session) => session + 1);
    setFormOpen(true);
  };

  const openAddForm = () => {
    setDrawerOpen(false);
    setTimeout(() => openForm(null), DRAWER_CLOSE_DELAY_MS);
  };

  const openEditForm = (row: DepositRow) => openForm(row.id);

  const submitForm = async (values: TValues) => {
    const payload = kind.toPayload(values);
    try {
      if (editingId) {
        await actions.update(editingId, payload);
        toast.success(`${kind.singular} updated successfully`);
      } else {
        await actions.add(payload);
        toast.success(`${kind.singular} added successfully`);
      }
      setFormOpen(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const confirmDelete = async () => {
    if (!deletingRow) return;
    try {
      await actions.remove(deletingRow.id);
      toast.success(`Deleted "${deletingRow.name}"`);
      setDeletingRow(null);
    } catch (error) {
      toast.error(`Could not delete ${kind.singular.toLowerCase()}`, {
        description: errorMessage(error),
      });
    }
  };

  if (isLoading) return <DepositPageSkeleton />;

  if (hasError) {
    return (
      <div className="p-4">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-center flex-1">{kind.plural}</h1>
        </div>
        <div className="text-red-500 text-center">Error loading {kind.singular} data</div>
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold text-center flex-1">{kind.plural}</h1>
        <DepositAccountsDrawer
          rows={rows}
          plural={kind.plural}
          abbreviation={kind.abbreviation}
          rateSuffix={kind.rateSuffix}
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          onAddClick={openAddForm}
        />
      </div>

      <DepositFormDialog
        kind={kind}
        open={formOpen}
        onOpenChange={setFormOpen}
        formKey={`${editingId ?? NEW_DEPOSIT_FORM_KEY}-${formSession}`}
        editing={editingDeposit}
        isPending={actions.isSaving}
        onSubmit={submitForm}
      />

      <DeleteDepositDialog
        depositName={deletingRow?.name ?? null}
        singular={kind.singular}
        isPending={actions.isDeleting}
        onOpenChange={(open) => !open && setDeletingRow(null)}
        onConfirm={confirmDelete}
      />

      {rows.length > 0 ? (
        <div className="space-y-6">
          <DepositSummaryCards rows={rows} averageRateClassName={kind.averageRateClassName} />
          <DepositTimelineChart
            rows={rows}
            singular={kind.singular}
            growthSubtitle={kind.growthSubtitle}
            timelineDescription={kind.timelineDescription}
          />
          <DepositDetailsTable
            rows={rows}
            singular={kind.singular}
            abbreviation={kind.abbreviation}
            rateSuffix={kind.rateSuffix}
            tableDescription={kind.tableDescription}
            onEdit={openEditForm}
            onDelete={setDeletingRow}
          />
        </div>
      ) : (
        deposits && (
          <div className="text-center text-muted-foreground">
            No {kind.plural} found. Add some {kind.abbreviation}s to see your portfolio.
          </div>
        )
      )}
    </div>
  );
}
