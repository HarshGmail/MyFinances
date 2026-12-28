import { ideaBenchmarkFields } from './ideaBenchmark';
import {
  IdeaAction,
  IdeaStatus,
  BUY_ACTIONS,
  OutcomeRow,
  OutcomeStats,
  summariseOutcomes,
} from './ideaEvaluation';
import { istDateString } from './nseClock';
import { NiftySeries, niftyReturnPercent } from './niftyBenchmark';
import {
  buildCostAssumptions,
  chargesForSide,
  classifyHolding,
  CostAssumptions,
  estimateTaxAcrossTrades,
  roundTripCharges,
  TaxableGain,
  TradingCostSettings,
} from './tradingCosts';
import { EXTERNAL_SOURCE, IdeaSource } from './types';

export const HYPOTHETICAL_BUDGET_PER_IDEA_INR = 10000;
const PERCENT = 100;
const EXCLUDED_PAPER_STATUSES: readonly IdeaStatus[] = ['replaced', 'not_triggered'];

export interface PositionTransaction {
  id: string;
  stockName: string;
  type: 'credit' | 'debit';
  date: Date;
  numOfShares: number;
  amount: number;
}

export interface AccountabilityIdea {
  symbol: string;
  source: IdeaSource;
  sourceModel?: string;
  action: IdeaAction;
  status: IdeaStatus;
  priceAtIssue: number;
  closePrice: number | null;
  issuedOn: string;
  closedOn: string | null;
  takenTransactionIds: string[];
}

export interface AccountabilityRun {
  startedAt: Date;
  costInr: number;
  ideaCount: number;
}

export interface AccountabilityInput {
  now: Date;
  monthStart: Date;
  runs: AccountabilityRun[];
  ideas: AccountabilityIdea[];
  transactions: PositionTransaction[];
  currentPrices: Record<string, number | null>;
  nifty: NiftySeries | null;
  costSettings: TradingCostSettings;
}

export interface TakenSummary {
  count: number;
  realisedInr: number;
  unrealisedInr: number;
  pnlInr: number;
  roiPercent: number | null;
  chargesInr: number;
  estimatedTaxInr: number;
  netPnlInr: number;
  niftyPnlInr: number | null;
  netVsNiftyInr: number | null;
}

export interface PaperSummary {
  label: 'hypothetical';
  budgetPerIdeaInr: number;
  ideaCount: number;
  pnlInr: number;
  chargesInr: number;
  estimatedTaxInr: number;
  netPnlInr: number;
}

export interface SourceBreakdown extends OutcomeStats {
  source: IdeaSource;
  sourceModel: string | null;
  ideaCount: number;
  costInr: number;
  taken: TakenSummary;
  paper: PaperSummary;
}

export interface AccountabilitySummary {
  aiSpend: {
    allTimeInr: number;
    thisMonthInr: number;
    runCount: number;
    ideaCount: number;
    costPerIdeaInr: number | null;
  };
  taken: TakenSummary;
  paper: PaperSummary;
  bySource: SourceBreakdown[];
  costAssumptions: CostAssumptions;
}

interface PositionState {
  shares: number;
  averageCost: number;
}

export function averageCostBefore(
  transactions: PositionTransaction[],
  cutoff: Date
): PositionState {
  const state: PositionState = { shares: 0, averageCost: 0 };
  const ordered = transactions
    .filter((tx) => tx.date.getTime() < cutoff.getTime())
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  for (const tx of ordered) {
    if (tx.type === 'credit') {
      const totalCost = state.averageCost * state.shares + tx.amount;
      state.shares += tx.numOfShares;
      state.averageCost = state.shares > 0 ? totalCost / state.shares : 0;
    } else {
      state.shares = Math.max(0, state.shares - tx.numOfShares);
    }
  }
  return state;
}

interface TradeContext {
  todayOn: string;
  nifty: NiftySeries | null;
  settings: TradingCostSettings;
}

interface HeldLot {
  shares: number;
  boughtOn: string;
}

interface TakenTradeResult {
  realised: number;
  unrealised: number;
  chargesInr: number;
  gains: TaxableGain[];
  niftyPnlInr: number;
  niftyComplete: boolean;
}

const EMPTY_TRADE_RESULT: TakenTradeResult = {
  realised: 0,
  unrealised: 0,
  chargesInr: 0,
  gains: [],
  niftyPnlInr: 0,
  niftyComplete: true,
};

function heldLotsBefore(transactions: PositionTransaction[], cutoff: Date): HeldLot[] {
  const lots: HeldLot[] = [];
  const ordered = transactions
    .filter((tx) => tx.date.getTime() < cutoff.getTime())
    .sort((a, b) => a.date.getTime() - b.date.getTime());
  for (const tx of ordered) {
    if (tx.type === 'credit') {
      lots.push({ shares: tx.numOfShares, boughtOn: istDateString(tx.date) });
      continue;
    }
    let toConsume = tx.numOfShares;
    while (toConsume > 0 && lots.length > 0) {
      const consumed = Math.min(lots[0].shares, toConsume);
      lots[0].shares -= consumed;
      toConsume -= consumed;
      if (lots[0].shares <= 0) lots.shift();
    }
  }
  return lots;
}

function lotsSoldBy(transactions: PositionTransaction[], sale: PositionTransaction): HeldLot[] {
  const sold: HeldLot[] = [];
  let remaining = sale.numOfShares;
  for (const lot of heldLotsBefore(transactions, sale.date)) {
    if (remaining <= 0) break;
    const consumed = Math.min(lot.shares, remaining);
    sold.push({ shares: consumed, boughtOn: lot.boughtOn });
    remaining -= consumed;
  }
  return sold;
}

function niftyPnlOn(amountInr: number, returnPercent: number | null): number | null {
  return returnPercent === null ? null : (amountInr * returnPercent) / PERCENT;
}

function unrealisedBuyResult(
  tx: PositionTransaction,
  currentPrice: number | null,
  context: TradeContext
): TakenTradeResult {
  if (currentPrice === null) {
    return {
      ...EMPTY_TRADE_RESULT,
      chargesInr: chargesForSide('buy', tx.amount, context.settings).total,
    };
  }
  const boughtOn = istDateString(tx.date);
  const valueNow = tx.numOfShares * currentPrice;
  const gain = valueNow - tx.amount;
  const niftyPnl = niftyPnlOn(
    tx.amount,
    niftyReturnPercent(context.nifty, boughtOn, context.todayOn)
  );
  return {
    realised: 0,
    unrealised: gain,
    chargesInr: roundTripCharges(tx.amount, valueNow, context.settings).total,
    gains: [{ gain, holding: classifyHolding(boughtOn, context.todayOn) }],
    niftyPnlInr: niftyPnl ?? 0,
    niftyComplete: niftyPnl !== null,
  };
}

function realisedSellResult(
  tx: PositionTransaction,
  symbolTransactions: PositionTransaction[],
  context: TradeContext
): TakenTradeResult {
  const { averageCost } = averageCostBefore(symbolTransactions, tx.date);
  const realised = tx.amount - averageCost * tx.numOfShares;
  const soldOn = istDateString(tx.date);
  const slices = lotsSoldBy(symbolTransactions, tx);
  const matchedShares = slices.reduce((sum, slice) => sum + slice.shares, 0);
  const unmatchedShares = Math.max(0, tx.numOfShares - matchedShares);
  const gains: TaxableGain[] = slices.map((slice) => ({
    gain: (realised * slice.shares) / tx.numOfShares,
    holding: classifyHolding(slice.boughtOn, soldOn),
  }));
  if (unmatchedShares > 0) {
    gains.push({ gain: (realised * unmatchedShares) / tx.numOfShares, holding: 'STCG' });
  }
  const niftyPnls = slices.map((slice) =>
    niftyPnlOn(
      averageCost * slice.shares,
      niftyReturnPercent(context.nifty, slice.boughtOn, soldOn)
    )
  );
  return {
    realised,
    unrealised: 0,
    chargesInr: chargesForSide('sell', tx.amount, context.settings).total,
    gains,
    niftyPnlInr: niftyPnls.reduce<number>((sum, pnl) => sum + (pnl ?? 0), 0),
    niftyComplete: niftyPnls.every((pnl) => pnl !== null),
  };
}

function mergeTradeResults(left: TakenTradeResult, right: TakenTradeResult): TakenTradeResult {
  return {
    realised: left.realised + right.realised,
    unrealised: left.unrealised + right.unrealised,
    chargesInr: left.chargesInr + right.chargesInr,
    gains: [...left.gains, ...right.gains],
    niftyPnlInr: left.niftyPnlInr + right.niftyPnlInr,
    niftyComplete: left.niftyComplete && right.niftyComplete,
  };
}

function takenIdeaResult(
  idea: AccountabilityIdea,
  transactions: PositionTransaction[],
  currentPrice: number | null,
  context: TradeContext
): TakenTradeResult {
  const linked = transactions.filter(
    (tx) => tx.stockName === idea.symbol && idea.takenTransactionIds.includes(tx.id)
  );
  const symbolTransactions = transactions.filter((tx) => tx.stockName === idea.symbol);
  return linked.reduce((result, tx) => {
    const txResult =
      tx.type === 'credit'
        ? unrealisedBuyResult(tx, currentPrice, context)
        : realisedSellResult(tx, symbolTransactions, context);
    return mergeTradeResults(result, txResult);
  }, EMPTY_TRADE_RESULT);
}

interface PaperTrade {
  pnl: number;
  chargesInr: number;
  gain: TaxableGain | null;
}

function paperTradeFor(
  idea: AccountabilityIdea,
  currentPrice: number | null,
  context: TradeContext
): PaperTrade | null {
  if (idea.action === 'HOLD' || EXCLUDED_PAPER_STATUSES.includes(idea.status)) return null;
  if (idea.priceAtIssue <= 0) return null;
  const isOpen = idea.status === 'open';
  const exitPrice = isOpen ? currentPrice : idea.closePrice;
  if (exitPrice === null) return null;
  const shares = Math.floor(HYPOTHETICAL_BUDGET_PER_IDEA_INR / idea.priceAtIssue);
  if (shares < 1) return null;
  const move = exitPrice - idea.priceAtIssue;
  const buyValue = shares * idea.priceAtIssue;
  if (!(BUY_ACTIONS as readonly string[]).includes(idea.action)) {
    return {
      pnl: -shares * move,
      chargesInr: chargesForSide('sell', buyValue, context.settings).total,
      gain: null,
    };
  }
  const exitOn = isOpen ? context.todayOn : (idea.closedOn ?? context.todayOn);
  return {
    pnl: shares * move,
    chargesInr: roundTripCharges(buyValue, shares * exitPrice, context.settings).total,
    gain: { gain: shares * move, holding: classifyHolding(idea.issuedOn, exitOn) },
  };
}

function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

function summariseTaken(
  ideas: AccountabilityIdea[],
  input: AccountabilityInput,
  context: TradeContext,
  costInr: number
): TakenSummary {
  const takenIdeas = ideas.filter((idea) => idea.takenTransactionIds.length > 0);
  const totals = takenIdeas.reduce(
    (sum, idea) =>
      mergeTradeResults(
        sum,
        takenIdeaResult(idea, input.transactions, input.currentPrices[idea.symbol] ?? null, context)
      ),
    EMPTY_TRADE_RESULT
  );
  const pnl = totals.realised + totals.unrealised;
  const estimatedTax = estimateTaxAcrossTrades(totals.gains);
  const netPnl = pnl - totals.chargesInr - estimatedTax;
  const niftyKnown = context.nifty !== null && totals.niftyComplete;
  return {
    count: takenIdeas.length,
    realisedInr: roundInr(totals.realised),
    unrealisedInr: roundInr(totals.unrealised),
    pnlInr: roundInr(pnl),
    roiPercent: costInr > 0 ? roundInr((pnl / costInr) * 100) : null,
    chargesInr: roundInr(totals.chargesInr),
    estimatedTaxInr: roundInr(estimatedTax),
    netPnlInr: roundInr(netPnl),
    niftyPnlInr: niftyKnown ? roundInr(totals.niftyPnlInr) : null,
    netVsNiftyInr: niftyKnown ? roundInr(netPnl - totals.niftyPnlInr) : null,
  };
}

function summarisePaper(
  ideas: AccountabilityIdea[],
  input: AccountabilityInput,
  context: TradeContext
): PaperSummary {
  const trades = ideas
    .map((idea) => paperTradeFor(idea, input.currentPrices[idea.symbol] ?? null, context))
    .filter((trade): trade is PaperTrade => trade !== null);
  const pnl = trades.reduce((sum, trade) => sum + trade.pnl, 0);
  const charges = trades.reduce((sum, trade) => sum + trade.chargesInr, 0);
  const gains = trades.flatMap((trade) => (trade.gain ? [trade.gain] : []));
  const estimatedTax = estimateTaxAcrossTrades(gains);
  return {
    label: 'hypothetical',
    budgetPerIdeaInr: HYPOTHETICAL_BUDGET_PER_IDEA_INR,
    ideaCount: trades.length,
    pnlInr: roundInr(pnl),
    chargesInr: roundInr(charges),
    estimatedTaxInr: roundInr(estimatedTax),
    netPnlInr: roundInr(pnl - charges - estimatedTax),
  };
}

function outcomeRowsFor(
  ideas: AccountabilityIdea[],
  input: AccountabilityInput,
  context: TradeContext
): OutcomeRow[] {
  return ideas.map((idea) => ({
    ...idea,
    ...ideaBenchmarkFields(idea, {
      nifty: context.nifty,
      settings: context.settings,
      todayOn: context.todayOn,
      currentPrice: input.currentPrices[idea.symbol] ?? null,
    }),
  }));
}

function sourceKey(idea: AccountabilityIdea): string {
  return idea.source === EXTERNAL_SOURCE ? `${idea.source}:${idea.sourceModel ?? ''}` : idea.source;
}

const SOURCE_ORDER: IdeaSource[] = ['ai', 'levels', EXTERNAL_SOURCE];

function compareSourceGroups(a: AccountabilityIdea[], b: AccountabilityIdea[]): number {
  const orderDifference = SOURCE_ORDER.indexOf(a[0].source) - SOURCE_ORDER.indexOf(b[0].source);
  if (orderDifference !== 0) return orderDifference;
  return (a[0].sourceModel ?? '').localeCompare(b[0].sourceModel ?? '');
}

function summariseBySource(
  input: AccountabilityInput,
  context: TradeContext,
  runSpendInr: number
): SourceBreakdown[] {
  const groups = new Map<string, AccountabilityIdea[]>();
  for (const idea of input.ideas) {
    const key = sourceKey(idea);
    groups.set(key, [...(groups.get(key) ?? []), idea]);
  }
  return [...groups.values()].sort(compareSourceGroups).map((ideas) => {
    const { source, sourceModel } = ideas[0];
    const costInr = source === 'ai' ? runSpendInr : 0;
    return {
      source,
      sourceModel: source === EXTERNAL_SOURCE ? (sourceModel ?? null) : null,
      ideaCount: ideas.length,
      costInr: roundInr(costInr),
      ...summariseOutcomes(outcomeRowsFor(ideas, input, context)),
      taken: summariseTaken(ideas, input, context, costInr),
      paper: summarisePaper(ideas, input, context),
    };
  });
}

export function summariseAccountability(input: AccountabilityInput): AccountabilitySummary {
  const allTimeInr = input.runs.reduce((sum, run) => sum + run.costInr, 0);
  const thisMonthInr = input.runs
    .filter((run) => run.startedAt.getTime() >= input.monthStart.getTime())
    .reduce((sum, run) => sum + run.costInr, 0);
  const ideaCount = input.runs.reduce((sum, run) => sum + run.ideaCount, 0);
  const context: TradeContext = {
    todayOn: istDateString(input.now),
    nifty: input.nifty,
    settings: input.costSettings,
  };

  return {
    aiSpend: {
      allTimeInr: roundInr(allTimeInr),
      thisMonthInr: roundInr(thisMonthInr),
      runCount: input.runs.length,
      ideaCount,
      costPerIdeaInr: ideaCount > 0 ? roundInr(allTimeInr / ideaCount) : null,
    },
    taken: summariseTaken(input.ideas, input, context, allTimeInr),
    paper: summarisePaper(input.ideas, input, context),
    bySource: summariseBySource(input, context, allTimeInr),
    costAssumptions: buildCostAssumptions(input.costSettings),
  };
}
