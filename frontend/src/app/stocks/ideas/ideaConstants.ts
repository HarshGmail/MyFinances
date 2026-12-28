import type {
  StockIdeaAction,
  StockIdeaSource,
  StockIdeaStatus,
  StockIdeaStyle,
  StockPriceTriggerAction,
  StockPriceTriggerDirection,
  StockPriceTriggerStatus,
} from '@myfinances/core/types';

export const STOCK_IDEA_STYLE_LABELS: Record<StockIdeaStyle, string> = {
  swing: 'Swing',
  longTerm: 'Long-term',
};

export const STOCK_IDEA_STYLE_TABS: { value: StockIdeaStyle; label: string }[] = (
  ['swing', 'longTerm'] as const
).map((value) => ({ value, label: STOCK_IDEA_STYLE_LABELS[value] }));

export const DEFAULT_STOCK_IDEA_STYLE: StockIdeaStyle = 'swing';

export const ACTION_BADGE_CLASSNAMES: Record<StockIdeaAction, string> = {
  BUY: 'border-emerald-600/40 bg-emerald-600/15 text-emerald-700 dark:text-emerald-400',
  ADD: 'border-emerald-600/40 bg-emerald-600/15 text-emerald-700 dark:text-emerald-400',
  HOLD: 'border-border bg-muted text-muted-foreground',
  TRIM: 'border-amber-600/40 bg-amber-500/15 text-amber-700 dark:text-amber-400',
  SELL: 'border-red-600/40 bg-red-600/15 text-red-700 dark:text-red-400',
};

export const CLOSED_IDEA_STATUS_LABELS: Record<StockIdeaStatus, string> = {
  open: 'Open',
  target_hit: 'Target hit',
  stop_hit: 'Stop hit',
  expired: 'Expired',
  not_triggered: 'Not triggered',
};

export const TRANSACTION_TYPE_LABELS: Record<'credit' | 'debit', string> = {
  credit: 'Buy',
  debit: 'Sell',
};

export const PROFIT_TEXT_CLASSNAME = 'text-emerald-600 dark:text-emerald-400';
export const LOSS_TEXT_CLASSNAME = 'text-red-600 dark:text-red-400';

export const WATCHLIST_MAX_SYMBOLS = 100;
export const WATCHLIST_SEARCH_MIN_LENGTH = 3;
export const RECENT_TRANSACTION_LIMIT = 10;

export const IDEA_TARGET_TRIGGER_NOTE = 'Idea target';
export const IDEA_STOP_TRIGGER_NOTE = 'Idea stop';
export const TRIGGERS_NOTE_TEXT =
  'You get a notification when a price crosses your level, repeated until you acknowledge it.';
export const EMPTY_TRIGGERS_TEXT = 'No price triggers set. Add one from an idea or a stock page.';
export const TRIGGERS_LOAD_ERROR_TEXT = 'Price triggers are unavailable right now.';
export const TRIGGER_CREATED_TEXT = 'Price trigger set';
export const TRIGGER_CREATE_FAILED_TEXT = 'Could not set the price trigger.';
export const TRIGGER_CANCELLED_TEXT = 'Price trigger cancelled';
export const TRIGGER_CANCEL_FAILED_TEXT = 'Could not cancel the price trigger.';
export const TRIGGER_ACK_FAILED_TEXT = 'Could not acknowledge the price trigger.';
export const TRIGGER_PRICE_INVALID_TEXT = 'Enter a price above zero.';
export const TRIGGER_NOTE_MAX_LENGTH = 200;

export const TRIGGER_DIRECTION_LABELS: Record<StockPriceTriggerDirection, string> = {
  above: 'Above',
  below: 'Below',
};

export const TRIGGER_DIRECTIONS: StockPriceTriggerDirection[] = ['above', 'below'];

export const TRIGGER_ACTIONS: StockPriceTriggerAction[] = ['ALERT', 'BUY', 'SELL'];
export const DEFAULT_TRIGGER_ACTION: StockPriceTriggerAction = 'ALERT';
export const DEFAULT_TRIGGER_DIRECTION: StockPriceTriggerDirection = 'above';

export const LIVE_TRIGGER_STATUSES: ReadonlyArray<StockPriceTriggerStatus> = ['armed', 'firing'];
export const TRIGGER_STATUS_LABELS: Record<'armed' | 'firing', string> = {
  armed: 'Armed',
  firing: 'Firing',
};

export const PAPER_BUDGET_LABEL = 'Hypothetical';
export const RECENT_RUN_WINDOW_MS = 24 * 60 * 60 * 1000;

export const HTTP_CONFLICT_STATUS = 409;
export const HTTP_TOO_MANY_REQUESTS_STATUS = 429;

export const IDEA_CHART_RANGE = '6m';
export const IDEA_CHART_INTERVAL = '1d';
export const IDEA_CHART_HEIGHT_PX = 300;
export const IDEA_CHART_FONT_SIZE = '11px';

export const IDEA_CHART_COLORS = {
  price: '#3b82f6',
  entryBand: 'rgba(59, 130, 246, 0.15)',
  target: '#16a34a',
  stop: '#dc2626',
};

export const IDEA_CHART_TEXT_COLORS = {
  dark: '#fff',
  light: '#18181b',
};

export const IDEA_CHART_GRID_COLORS = {
  dark: '#374151',
  light: '#e5e7eb',
};

export const DATE_LABEL_FORMAT = 'dd MMM yyyy';
export const RUN_TIME_FORMAT = 'dd MMM, HH:mm';

export const NO_VALUE_TEXT = '—';
export const NO_STOP_TEXT = 'No stop';
export const NOT_AVAILABLE_TEXT = 'n/a';
export const NO_RESOLVED_IDEAS_TEXT = 'No resolved ideas yet';
export const FIXED_SOURCE_LABELS: Record<Exclude<StockIdeaSource, 'external'>, string> = {
  ai: 'Claude Haiku',
  levels: 'Price levels',
};
export const EXTERNAL_SOURCE_FALLBACK_LABEL = 'Outside AI';
export const SOURCE_BREAKDOWN_TITLE = 'Which source makes money';
export const SOURCE_BREAKDOWN_NOTE =
  'Each source is scored on its own ideas. Only Claude Haiku has an API cost.';

export const COMPUTED_LEVELS_NOTE = 'Computed levels, no AI';
export const CHART_UNAVAILABLE_TEXT = 'Chart data unavailable for this range';

export const AI_OFF_BANNER_TEXT =
  'AI reasoning is off. Levels below are computed from price data only.';
export const DISCLAIMER_TEXT =
  'Ideas come from price data and news. They are not financial advice; check before you trade.';
export const EMPTY_IDEAS_TEXT =
  'No open ideas for this style yet. Ideas appear after the daily run or when you press Refresh now.';
export const IDEAS_LOAD_ERROR_TEXT = 'Could not load ideas. Try again in a moment.';
export const EMPTY_TRACK_RECORD_TEXT = 'No closed ideas yet; give it a few weeks.';
export const WATCHLIST_NOTE_TEXT =
  'Holdings and watchlist together feed the ideas, up to 40 stocks.';
export const PAPER_PNL_NOTE_TEXT = 'Paper P&L is hypothetical. It is not money you made or lost.';

export const NET_RETURN_NOTE_TEXT =
  'Net return is after brokerage, STT, stamp duty, exchange fees, GST, DP charge and estimated capital-gains tax on a notional position.';
export const NIFTY_COMPARISON_NOTE_TEXT =
  'Nifty is compared for BUY and ADD ideas only: the alternative to a sell call is not holding the index.';
export const ASSUMPTIONS_TITLE = 'Assumptions';
export const LTCG_EXEMPTION_NOT_APPLIED_TEXT = 'LTCG exemption not applied';
