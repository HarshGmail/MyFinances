import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BackendClient } from '../backendClient.js';
import { runTool } from '../toolResults.js';

const MAX_REPEAT_EVERY_MINUTES = 60;
const MAX_REPEATS_LIMIT = 100;
const MAX_NOTE_LENGTH = 200;
const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

const triggerIdSchema = z
  .string()
  .regex(OBJECT_ID_PATTERN, 'must be a 24-character id')
  .describe('Trigger id from price_triggers_list.');

const triggerFields = {
  direction: z
    .enum(['above', 'below'])
    .describe('"above" fires when the price rises to the level, "below" when it falls to it.'),
  price: z.number().positive().describe('Trigger level in INR.'),
  action: z
    .enum(['BUY', 'SELL', 'ALERT'])
    .describe('What the alert tells the user to do. ALERT is a plain price alert (default).'),
  note: z.string().max(MAX_NOTE_LENGTH).describe('Short reminder shown in the notification.'),
  repeatEveryMinutes: z
    .number()
    .int()
    .min(1)
    .max(MAX_REPEAT_EVERY_MINUTES)
    .describe('Minutes between repeat notifications until acknowledged (default 2).'),
  maxRepeats: z
    .number()
    .int()
    .min(0)
    .max(MAX_REPEATS_LIMIT)
    .describe('Maximum repeat notifications after the first (default 30).'),
};

const createInputSchema = z.object({
  symbol: z.string().min(1).describe('NSE ticker, e.g. "INFY". No .NS or .BO suffix.'),
  direction: triggerFields.direction,
  price: triggerFields.price,
  action: triggerFields.action.optional(),
  note: triggerFields.note.optional(),
  repeatEveryMinutes: triggerFields.repeatEveryMinutes.optional(),
  maxRepeats: triggerFields.maxRepeats.optional(),
});

const updateInputSchema = z.object({
  triggerId: triggerIdSchema,
  direction: triggerFields.direction.optional(),
  price: triggerFields.price.optional(),
  action: triggerFields.action.optional(),
  note: triggerFields.note.optional(),
  repeatEveryMinutes: triggerFields.repeatEveryMinutes.optional(),
  maxRepeats: triggerFields.maxRepeats.optional(),
});

export function registerPriceTriggerTools(server: McpServer, client: BackendClient): void {
  server.registerTool(
    'price_triggers_list',
    {
      description:
        "The user's price triggers that are not cancelled: armed (waiting), firing (level crossed, notifying until acknowledged) and acknowledged. Each has id, symbol, direction, price in INR, action, note, status, repeat settings and, once fired, firedAt and firedPrice.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => runTool(() => client.get('/stocks/triggers'))
  );

  server.registerTool(
    'price_triggers_create',
    {
      description:
        'Arm a price trigger: the user gets a push notification, repeated until acknowledged, when the stock crosses the level during NSE market hours. Typical use is the target or stop of a stock idea.',
      inputSchema: createInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (input) => runTool(() => client.post('/stocks/triggers', input))
  );

  server.registerTool(
    'price_triggers_update',
    {
      description:
        'Change the level, direction, action, note or repeat settings of an armed trigger. Only armed triggers can be edited; a firing or acknowledged one returns 409. Send only the fields to change.',
      inputSchema: updateInputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ triggerId, ...changes }) =>
      runTool(() => client.patch(`/stocks/triggers/${triggerId}`, changes))
  );

  server.registerTool(
    'price_triggers_cancel',
    {
      description:
        'Cancel an armed or firing price trigger so it never notifies again. It disappears from price_triggers_list.',
      inputSchema: z.object({ triggerId: triggerIdSchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ triggerId }) => runTool(() => client.delete(`/stocks/triggers/${triggerId}`))
  );

  server.registerTool(
    'price_triggers_acknowledge',
    {
      description:
        'Acknowledge a firing trigger to stop its repeat notifications. Only triggers with status firing can be acknowledged.',
      inputSchema: z.object({ triggerId: triggerIdSchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ triggerId }) => runTool(() => client.post(`/stocks/triggers/${triggerId}/ack`, {}))
  );
}
