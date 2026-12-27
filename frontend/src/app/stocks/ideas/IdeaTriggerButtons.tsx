'use client';

import { toast } from 'sonner';
import { useCreateStockTriggerMutation } from '@myfinances/core/api/mutations/stockIdeas';
import type { StockIdea, StockPriceTriggerInput } from '@myfinances/core/types';
import { Button } from '@/components/ui/button';
import {
  IDEA_STOP_TRIGGER_NOTE,
  IDEA_TARGET_TRIGGER_NOTE,
  TRIGGER_CREATE_FAILED_TEXT,
  TRIGGER_CREATED_TEXT,
} from './ideaConstants';
import { apiErrorMessage, formatRupee } from './ideaFormat';

interface IdeaTriggerButtonsProps {
  idea: StockIdea;
}

export function IdeaTriggerButtons({ idea }: IdeaTriggerButtonsProps) {
  const createTrigger = useCreateStockTriggerMutation();
  const { symbol, target, stop } = idea;

  const setTrigger = (input: StockPriceTriggerInput) => {
    createTrigger.mutate(input, {
      onSuccess: () => toast.success(TRIGGER_CREATED_TEXT),
      onError: (error) => toast.error(apiErrorMessage(error, TRIGGER_CREATE_FAILED_TEXT)),
    });
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        disabled={createTrigger.isPending}
        onClick={() =>
          setTrigger({
            symbol,
            action: 'SELL',
            direction: 'above',
            price: target,
            note: IDEA_TARGET_TRIGGER_NOTE,
          })
        }
      >
        Sell trigger at {formatRupee(target)}
      </Button>
      {stop !== null && (
        <Button
          variant="outline"
          size="sm"
          disabled={createTrigger.isPending}
          onClick={() =>
            setTrigger({
              symbol,
              action: 'SELL',
              direction: 'below',
              price: stop,
              note: IDEA_STOP_TRIGGER_NOTE,
            })
          }
        >
          Stop trigger at {formatRupee(stop)}
        </Button>
      )}
    </div>
  );
}
