'use client';

import { Loader2, RefreshCw } from 'lucide-react';
import { useRefreshStockIdeasMutation } from '@myfinances/core/api/mutations/stockIdeas';
import type { StockIdeasResponse } from '@myfinances/core/types';
import { Button } from '@/components/ui/button';
import { formatRunStartedAt, refreshFailureMessage, refreshesLeftLabel } from './ideaFormat';

interface RefreshPanelProps {
  overview: StockIdeasResponse | undefined;
}

export function RefreshPanel({ overview }: RefreshPanelProps) {
  const refresh = useRefreshStockIdeasMutation();
  const isRunning = Boolean(overview?.isRunning) || refresh.isPending;
  const refreshesRemaining = overview?.refreshesRemaining ?? 0;
  const isDisabled = isRunning || refreshesRemaining <= 0;
  const lastRun = overview?.lastRun ?? null;

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-1 text-sm text-muted-foreground">
        {overview && <div>{refreshesLeftLabel(refreshesRemaining)}</div>}
        {lastRun && (
          <div>
            Last run {formatRunStartedAt(lastRun.startedAt)}
            {lastRun.status === 'failed' && ' (failed)'}
          </div>
        )}
        {refresh.isError && (
          <div role="alert" className="text-destructive">
            {refreshFailureMessage(refresh.error)}
          </div>
        )}
      </div>
      <Button
        onClick={() => refresh.mutate()}
        disabled={isDisabled}
        className="self-start sm:self-auto"
      >
        {isRunning ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        Refresh now
      </Button>
    </div>
  );
}
