'use client';

import { useMemo } from 'react';
import { toast } from 'sonner';
import {
  useAcknowledgeStockTriggerMutation,
  useCancelStockTriggerMutation,
} from '@myfinances/core/api/mutations/stockIdeas';
import { useStockTriggersQuery } from '@myfinances/core/api/query/stockIdeas';
import type { StockPriceTrigger } from '@myfinances/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  EMPTY_TRIGGERS_TEXT,
  LIVE_TRIGGER_STATUSES,
  TRIGGER_ACK_FAILED_TEXT,
  TRIGGER_CANCEL_FAILED_TEXT,
  TRIGGER_CANCELLED_TEXT,
  TRIGGER_DIRECTION_LABELS,
  TRIGGER_STATUS_LABELS,
  TRIGGERS_LOAD_ERROR_TEXT,
  TRIGGERS_NOTE_TEXT,
} from './ideaConstants';
import { apiErrorMessage, formatRupee } from './ideaFormat';

function isLiveTrigger(trigger: StockPriceTrigger): boolean {
  return LIVE_TRIGGER_STATUSES.includes(trigger.status);
}

export function PriceTriggers() {
  const { data: triggers, isLoading, isError } = useStockTriggersQuery();
  const cancelTrigger = useCancelStockTriggerMutation();
  const acknowledgeTrigger = useAcknowledgeStockTriggerMutation();
  const liveTriggers = useMemo(() => (triggers ?? []).filter(isLiveTrigger), [triggers]);
  const isSaving = cancelTrigger.isPending || acknowledgeTrigger.isPending;

  const handleCancel = (trigger: StockPriceTrigger) => {
    cancelTrigger.mutate(trigger.id, {
      onSuccess: () => toast.success(TRIGGER_CANCELLED_TEXT),
      onError: (error) => toast.error(apiErrorMessage(error, TRIGGER_CANCEL_FAILED_TEXT)),
    });
  };

  const handleAcknowledge = (trigger: StockPriceTrigger) => {
    acknowledgeTrigger.mutate(trigger.id, {
      onError: (error) => toast.error(apiErrorMessage(error, TRIGGER_ACK_FAILED_TEXT)),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Price triggers</CardTitle>
        <CardDescription>{TRIGGERS_NOTE_TEXT}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-16 w-full rounded-md" />
        ) : isError ? (
          <p className="text-sm text-muted-foreground">{TRIGGERS_LOAD_ERROR_TEXT}</p>
        ) : liveTriggers.length === 0 ? (
          <p className="text-sm text-muted-foreground">{EMPTY_TRIGGERS_TEXT}</p>
        ) : (
          <ul className="space-y-2">
            {liveTriggers.map((trigger) => {
              const isFiring = trigger.status === 'firing';
              return (
                <li
                  key={trigger.id}
                  className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold break-words">{trigger.symbol}</span>
                      <span className="text-muted-foreground">
                        {TRIGGER_DIRECTION_LABELS[trigger.direction]} {formatRupee(trigger.price)}
                      </span>
                      <Badge variant="outline">{trigger.action}</Badge>
                      {isFiring ? (
                        <Badge className="animate-pulse bg-red-600 text-white hover:bg-red-600">
                          {TRIGGER_STATUS_LABELS.firing}
                        </Badge>
                      ) : (
                        <Badge variant="secondary">{TRIGGER_STATUS_LABELS.armed}</Badge>
                      )}
                    </div>
                    {trigger.note && (
                      <p className="break-words text-muted-foreground">{trigger.note}</p>
                    )}
                  </div>

                  <div className="shrink-0">
                    {isFiring ? (
                      <Button
                        size="sm"
                        disabled={isSaving}
                        onClick={() => handleAcknowledge(trigger)}
                      >
                        Acknowledge
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isSaving}
                        onClick={() => handleCancel(trigger)}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
