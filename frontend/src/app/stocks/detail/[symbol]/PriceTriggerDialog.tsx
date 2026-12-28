'use client';

import { useState } from 'react';
import { Bell } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateStockTriggerMutation } from '@myfinances/core/api/mutations/stockIdeas';
import type { StockPriceTriggerAction, StockPriceTriggerDirection } from '@myfinances/core/types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DEFAULT_TRIGGER_ACTION,
  DEFAULT_TRIGGER_DIRECTION,
  TRIGGER_ACTIONS,
  TRIGGER_CREATE_FAILED_TEXT,
  TRIGGER_CREATED_TEXT,
  TRIGGER_DIRECTION_LABELS,
  TRIGGER_DIRECTIONS,
  TRIGGER_NOTE_MAX_LENGTH,
  TRIGGER_PRICE_INVALID_TEXT,
} from '../../ideas/ideaConstants';
import { apiErrorMessage } from '../../ideas/ideaFormat';

interface PriceTriggerDialogProps {
  symbol: string;
  currentPrice?: number;
}

export default function PriceTriggerDialog({ symbol, currentPrice }: PriceTriggerDialogProps) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [direction, setDirection] = useState<StockPriceTriggerDirection>(DEFAULT_TRIGGER_DIRECTION);
  const [action, setAction] = useState<StockPriceTriggerAction>(DEFAULT_TRIGGER_ACTION);
  const [note, setNote] = useState('');
  const createTrigger = useCreateStockTriggerMutation();

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setPrice(currentPrice === undefined ? '' : String(currentPrice));
      setDirection(DEFAULT_TRIGGER_DIRECTION);
      setAction(DEFAULT_TRIGGER_ACTION);
      setNote('');
    }
    setOpen(nextOpen);
  };

  const handleSave = () => {
    const level = Number(price);
    if (!Number.isFinite(level) || level <= 0) {
      toast.error(TRIGGER_PRICE_INVALID_TEXT);
      return;
    }
    createTrigger.mutate(
      { symbol, direction, price: level, action, note: note.trim() },
      {
        onSuccess: () => {
          toast.success(TRIGGER_CREATED_TEXT);
          setOpen(false);
        },
        onError: (error) => toast.error(apiErrorMessage(error, TRIGGER_CREATE_FAILED_TEXT)),
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Set a price trigger">
          <Bell className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Price trigger for {symbol}</DialogTitle>
          <DialogDescription>
            You get a notification when the price crosses this level.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="trigger-price">Price (₹)</Label>
            <Input
              id="trigger-price"
              type="number"
              min="0"
              step="0.05"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="trigger-direction">Direction</Label>
              <Select
                value={direction}
                onValueChange={(value) => setDirection(value as StockPriceTriggerDirection)}
              >
                <SelectTrigger id="trigger-direction" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRIGGER_DIRECTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {TRIGGER_DIRECTION_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="trigger-action">Action</Label>
              <Select
                value={action}
                onValueChange={(value) => setAction(value as StockPriceTriggerAction)}
              >
                <SelectTrigger id="trigger-action" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TRIGGER_ACTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="trigger-note">Note</Label>
            <Input
              id="trigger-note"
              value={note}
              maxLength={TRIGGER_NOTE_MAX_LENGTH}
              placeholder="Optional"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={createTrigger.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
