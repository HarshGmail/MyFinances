'use client';

import { useMemo } from 'react';
import { toast } from 'sonner';
import {
  useLinkStockIdeaTransactionMutation,
  useUnlinkStockIdeaTransactionMutation,
} from '@myfinances/core/api/mutations/stockIdeas';
import { useStockTransactionsQuery } from '@myfinances/core/api/query/stocks';
import type { StockIdea } from '@myfinances/core/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  apiErrorMessage,
  formatDayLabel,
  formatRupee,
  takeOptionsForIdea,
  type TakeOption,
  transactionTypeLabel,
} from './ideaFormat';

interface TakenDialogProps {
  idea: StockIdea;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const LINK_FAILED_MESSAGE = 'Could not update the link. Try again.';

export function TakenDialog({ idea, open, onOpenChange }: TakenDialogProps) {
  const { data: transactions, isLoading } = useStockTransactionsQuery();
  const linkMutation = useLinkStockIdeaTransactionMutation();
  const unlinkMutation = useUnlinkStockIdeaTransactionMutation();

  const options = useMemo(() => takeOptionsForIdea(idea, transactions), [idea, transactions]);
  const isSaving = linkMutation.isPending || unlinkMutation.isPending;
  const usesSuggestions = idea.suggestedTransactions.length > 0;

  const toggleLink = (option: TakeOption) => {
    const isLinked = idea.takenTransactionIds.includes(option.id);
    const mutation = isLinked ? unlinkMutation : linkMutation;
    mutation.mutate(
      { ideaId: idea.id, transactionId: option.id },
      {
        onError: (error) => toast.error(apiErrorMessage(error, LINK_FAILED_MESSAGE)),
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Did you take this idea?</DialogTitle>
          <DialogDescription>
            {usesSuggestions
              ? `These trades look like the idea for ${idea.symbol}. Link the ones you made.`
              : `Your recent ${idea.symbol} trades. Link the ones you made for this idea.`}
          </DialogDescription>
        </DialogHeader>

        {!usesSuggestions && isLoading ? (
          <Skeleton className="h-24 w-full rounded-md" />
        ) : options.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No {idea.symbol} trades found yet. Add one under Update Holdings, then come back.
          </p>
        ) : (
          <ul className="space-y-2">
            {options.map((option) => {
              const isLinked = idea.takenTransactionIds.includes(option.id);
              return (
                <li
                  key={option.id}
                  className="flex items-center justify-between gap-3 rounded-md border p-3"
                >
                  <div className="min-w-0 text-sm">
                    <div className="font-medium">
                      {formatDayLabel(option.date)} · {transactionTypeLabel(option.type)}
                    </div>
                    <div className="text-muted-foreground">
                      {option.shares} shares at {formatRupee(option.price)}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant={isLinked ? 'outline' : 'default'}
                    disabled={isSaving}
                    onClick={() => toggleLink(option)}
                  >
                    {isLinked ? 'Unlink' : 'Link'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
