import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { BackendClient } from '../backendClient.js';
import { runTool } from '../toolResults.js';
import { addToWatchlist, removeFromWatchlist, watchlistSymbols } from '../watchlist.js';

const MAX_SYMBOLS_PER_CALL = 100;
const MAX_THESIS_BULLETS = 6;
const MAX_RISK_BULLETS = 6;
const MAX_BULLET_LENGTH = 300;
const MAX_HORIZON_LENGTH = 60;
const MAX_SOURCE_MODEL_LENGTH = 60;
const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/i;

type WatchlistResponse = { symbols?: { symbol: string }[] };

const styleSchema = z.enum(['swing', 'longTerm']);
const objectIdSchema = z.string().regex(OBJECT_ID_PATTERN, 'must be a 24-character id');
const symbolsSchema = z.array(z.string().min(1)).min(1).max(MAX_SYMBOLS_PER_CALL);

const readOnly = { readOnlyHint: true, openWorldHint: false };

const submitIdeaInputSchema = z.object({
  symbol: z.string().min(1).describe('NSE ticker, e.g. "INFY". No .NS or .BO suffix.'),
  style: styleSchema.describe(
    '"swing" = 2 to 8 weeks (graded over 56 days). "longTerm" = 6 to 24 months (graded over 24 months).'
  ),
  action: z
    .enum(['BUY', 'ADD', 'HOLD', 'TRIM', 'SELL'])
    .describe(
      'BUY or ADD = open or grow a position. TRIM or SELL = reduce or exit. HOLD = no action.'
    ),
  entryLow: z.number().positive().describe('Bottom of the entry price zone in INR.'),
  entryHigh: z
    .number()
    .positive()
    .describe('Top of the entry price zone in INR. Must be at or above entryLow.'),
  target: z
    .number()
    .positive()
    .describe('Price target in INR. For BUY or ADD it must be above entryHigh.'),
  stop: z
    .number()
    .positive()
    .nullable()
    .describe(
      'Stop-loss price in INR. For BUY or ADD it must be below entryLow. Use null only when there is genuinely no stop (long-term ideas).'
    ),
  horizon: z
    .string()
    .min(1)
    .max(MAX_HORIZON_LENGTH)
    .describe('Short plain-text holding period, e.g. "4 to 6 weeks" or "12 to 18 months".'),
  confidence: z.enum(['low', 'medium', 'high']),
  thesis: z
    .array(z.string().min(1).max(MAX_BULLET_LENGTH))
    .min(1)
    .max(MAX_THESIS_BULLETS)
    .describe(
      `1 to ${MAX_THESIS_BULLETS} short bullets (each up to ${MAX_BULLET_LENGTH} characters).`
    ),
  risks: z
    .array(z.string().min(1).max(MAX_BULLET_LENGTH))
    .max(MAX_RISK_BULLETS)
    .describe(
      `0 to ${MAX_RISK_BULLETS} short bullets (each up to ${MAX_BULLET_LENGTH} characters).`
    ),
  sourceModel: z
    .string()
    .min(1)
    .max(MAX_SOURCE_MODEL_LENGTH)
    .describe(
      'Your own model name, e.g. "claude-opus-5-5". Used to compare which source makes money.'
    ),
});

export function registerStockIdeaTools(server: McpServer, client: BackendClient): void {
  server.registerTool(
    'stock_ideas_list',
    {
      description:
        'List the currently open stock ideas (buy/sell levels) for the user. Each idea has symbol, style (swing or longTerm), action, entry zone, target, stop, rewardRisk, horizon, confidence, thesis, risks, source (ai = built-in Claude Haiku, levels = price-level fallback, external = submitted by an outside AI via stock_ideas_submit), sourceModel, priceAtIssue and any linked transactions. All prices are INR. Call this before stock_ideas_submit to avoid duplicating an open idea.',
      inputSchema: z.object({
        style: styleSchema.optional().describe('Only return ideas of this style.'),
      }),
      annotations: readOnly,
    },
    async ({ style }) => runTool(() => client.get('/stocks/ideas', style ? { style } : undefined))
  );

  server.registerTool(
    'stock_ideas_history',
    {
      description:
        'Closed stock ideas (target_hit, stop_hit, expired, not_triggered) from every source with the signed return percent of each, the count of open ideas, and a track record per style (hit rate and average return). Each closed idea also has netReturnPercent after charges and tax, and BUY or ADD ideas have niftyReturnPercent and alphaPercent against the Nifty 50 (null if unavailable). Use it to judge how past ideas actually played out.',
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => runTool(() => client.get('/stocks/ideas/history'))
  );

  server.registerTool(
    'stock_ideas_track_record',
    {
      description:
        'Accountability for stock ideas in INR: what the built-in AI has cost (all time, this month, per idea), profit or loss on ideas the user actually took, ROI against that cost, and hypothetical paper P&L if every idea had been followed. bySource splits the results by ai, levels and each external sourceModel (hit rate, average return, taken and paper P&L), so you can see which source makes money. Returns are also net of costs: Indian delivery trading charges (brokerage, STT, stamp duty, exchange and SEBI fees, GST, DP charge) and estimated capital-gains tax (STCG 20 percent, LTCG 12.5 percent, plus cess, LTCG exemption not applied), shown as averageNetReturnPercent and taken and paper netPnlInr with chargesInr and estimatedTaxInr. Each source and taken summary is compared with simply holding the Nifty 50 (price index, no dividends): averageNiftyReturnPercent, averageAlphaPercent, beatNiftyCount out of benchmarkComparedCount (BUY and ADD ideas only), and taken niftyPnlInr and netVsNiftyInr. Nifty fields are null if the index data is unavailable. costAssumptions lists every rate and setting used.',
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => runTool(() => client.get('/stocks/ideas/accountability'))
  );

  server.registerTool(
    'stock_ideas_refresh',
    {
      description:
        'Run the built-in Claude Haiku idea job for the user now, over their holdings and watchlist. It costs a small Anthropic API charge each time and is rate-limited to 3 runs per day; it returns 409 if a run is already in progress. It takes a few minutes: it answers immediately with a run id, then call stock_ideas_list later. It never alters ideas submitted with stock_ideas_submit. Only use it when the user asks for fresh built-in ideas.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    async () => runTool(() => client.post('/stocks/ideas/refresh', {}))
  );

  server.registerTool(
    'stock_ideas_submit',
    {
      description:
        "Submit your own stock idea with concrete buy/sell levels into the user's Stock ideas page. It is tracked separately (source external, labelled with your sourceModel) so the user can compare which AI actually makes money. Before submitting, call stocks_get_portfolio_status and stock_watchlist_get for context on what the user holds and follows, and stock_ideas_list to avoid duplicates. Give concrete INR price levels: an entry zone, a target and a stop-loss, a short thesis (1 to 6 bullets) and the main risks, and set sourceModel to your own model name. The live price is fetched automatically; a symbol that does not resolve on NSE is rejected. A new idea replaces your previous open external idea for the same symbol and style. For BUY or ADD the target must be above the entry zone and the stop below it. The idea is graded automatically from daily prices: a BUY or ADD whose entry zone is not touched within 10 trading days is not_triggered; otherwise it ends as target_hit, stop_hit or expired.",
      inputSchema: submitIdeaInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (input) => runTool(() => client.post('/stocks/ideas', input))
  );

  server.registerTool(
    'stock_ideas_link_transaction',
    {
      description:
        'Mark that the user acted on a stock idea by linking one of their stock transactions (a buy for BUY/ADD ideas, a sell for TRIM/SELL ideas) to it. Linked ideas count towards the taken profit and loss in stock_ideas_track_record. The transaction must be for the same symbol as the idea. Get ideaId from stock_ideas_list and transactionId from stocks_get_transactions.',
      inputSchema: z.object({
        ideaId: objectIdSchema.describe('Idea id from stock_ideas_list.'),
        transactionId: objectIdSchema.describe('Stock transaction id.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ ideaId, transactionId }) =>
      runTool(() => client.post(`/stocks/ideas/${ideaId}/taken`, { transactionId }))
  );

  server.registerTool(
    'stock_ideas_unlink_transaction',
    {
      description:
        'Detach a previously linked transaction from a stock idea, so it no longer counts as taken. The transaction itself is untouched.',
      inputSchema: z.object({
        ideaId: objectIdSchema.describe('Idea id from stock_ideas_list.'),
        transactionId: objectIdSchema.describe('Transaction id that was linked to the idea.'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ ideaId, transactionId }) =>
      runTool(() => client.delete(`/stocks/ideas/${ideaId}/taken/${transactionId}`))
  );

  server.registerTool(
    'stock_watchlist_get',
    {
      description:
        'The stocks the user follows without necessarily owning them, as NSE tickers with the date each was added. The daily idea job covers holdings plus this list (up to 100 symbols).',
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => runTool(() => client.get('/stocks/watchlist'))
  );

  server.registerTool(
    'stock_watchlist_add',
    {
      description:
        "Add NSE tickers to the user's stock watchlist (no .NS or .BO suffix; duplicates are ignored). Existing symbols are kept. Returns the full list afterwards.",
      inputSchema: z.object({
        symbols: symbolsSchema.describe('NSE tickers to add, e.g. ["INFY", "TCS"].'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ symbols }) =>
      runTool(async () => {
        const current = await client.get<WatchlistResponse>('/stocks/watchlist');
        const merged = addToWatchlist(watchlistSymbols(current?.symbols), symbols);
        return client.put('/stocks/watchlist', { symbols: merged });
      })
  );

  server.registerTool(
    'stock_watchlist_remove',
    {
      description:
        "Remove NSE tickers from the user's stock watchlist. Other symbols are kept and holdings are not affected. Returns the full list afterwards.",
      inputSchema: z.object({
        symbols: symbolsSchema.describe('NSE tickers to remove, e.g. ["INFY"].'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    async ({ symbols }) =>
      runTool(async () => {
        const current = await client.get<WatchlistResponse>('/stocks/watchlist');
        const remaining = removeFromWatchlist(watchlistSymbols(current?.symbols), symbols);
        return client.put('/stocks/watchlist', { symbols: remaining });
      })
  );
}
