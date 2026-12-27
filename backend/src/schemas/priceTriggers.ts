import { z } from 'zod';
import { tickerSchema } from './stockIdeas';

export const TRIGGER_ACTIONS = ['BUY', 'SELL', 'ALERT'] as const;
export const TRIGGER_DIRECTIONS = ['above', 'below'] as const;
export const DEFAULT_REPEAT_EVERY_MINUTES = 2;
export const MAX_REPEAT_EVERY_MINUTES = 60;
export const DEFAULT_MAX_REPEATS = 30;
export const MAX_REPEATS_LIMIT = 100;
const MAX_NOTE_LENGTH = 200;

const triggerFieldsSchema = z.object({
  direction: z.enum(TRIGGER_DIRECTIONS),
  price: z.number().positive(),
  action: z.enum(TRIGGER_ACTIONS).default('ALERT'),
  note: z.string().trim().max(MAX_NOTE_LENGTH).default(''),
  repeatEveryMinutes: z
    .number()
    .int()
    .min(1)
    .max(MAX_REPEAT_EVERY_MINUTES)
    .default(DEFAULT_REPEAT_EVERY_MINUTES),
  maxRepeats: z.number().int().min(0).max(MAX_REPEATS_LIMIT).default(DEFAULT_MAX_REPEATS),
});

export const createTriggerSchema = triggerFieldsSchema.extend({
  symbol: tickerSchema,
});

export const updateTriggerSchema = triggerFieldsSchema.partial();

export type CreateTriggerInput = z.infer<typeof createTriggerSchema>;
export type UpdateTriggerInput = z.infer<typeof updateTriggerSchema>;
