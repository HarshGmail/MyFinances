import {
  IdeaAction,
  IdeaStatus,
  BUY_ACTIONS,
  OutcomeStats,
  summariseOutcomes,
} from './ideaEvaluation';
import { EXTERNAL_SOURCE, IdeaSource } from './types';

export const HYPOTHETICAL_BUDGET_PER_IDEA_INR = 10000;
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
}

export interface TakenSummary {
  count: number;
  realisedInr: number;
  unrealisedInr: number;
  pnlInr: number;
  roiPercent: number | null;
}

export interface PaperSummary {
  label: 'hypothetical';
  budgetPerIdeaInr: number;
  ideaCount: number;
  pnlInr: number;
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

function takenIdeaPnl(
  idea: AccountabilityIdea,
  transactions: PositionTransaction[],
  currentPrice: number | null
): { realised: number; unrealised: number } {
  const linked = transactions.filter(
    (tx) => tx.stockName === idea.symbol && idea.takenTransactionIds.includes(tx.id)
  );
  const symbolTransactions = transactions.filter((tx) => tx.stockName === idea.symbol);
  let realised = 0;
  let unrealised = 0;
  for (const tx of linked) {
    if (tx.type === 'credit' && currentPrice !== null) {
      unrealised += tx.numOfShares * currentPrice - tx.amount;
    }
    if (tx.type === 'debit') {
      const { averageCost } = averageCostBefore(symbolTransactions, tx.date);
      realised += tx.amount - averageCost * tx.numOfShares;
    }
  }
  return { realised, unrealised };
}

function paperPnlForIdea(idea: AccountabilityIdea, currentPrice: number | null): number | null {
  if (idea.action === 'HOLD' || EXCLUDED_PAPER_STATUSES.includes(idea.status)) return null;
  if (idea.priceAtIssue <= 0) return null;
  const exitPrice = idea.status === 'open' ? currentPrice : idea.closePrice;
  if (exitPrice === null) return null;
  const shares = Math.floor(HYPOTHETICAL_BUDGET_PER_IDEA_INR / idea.priceAtIssue);
  if (shares < 1) return null;
  const move = exitPrice - idea.priceAtIssue;
  const isBuy = (BUY_ACTIONS as readonly string[]).includes(idea.action);
  return shares * (isBuy ? move : -move);
}

function roundInr(value: number): number {
  return Math.round(value * 100) / 100;
}

function summariseTaken(
  ideas: AccountabilityIdea[],
  input: AccountabilityInput,
  costInr: number
): TakenSummary {
  const takenIdeas = ideas.filter((idea) => idea.takenTransactionIds.length > 0);
  const totals = takenIdeas.reduce(
    (sum, idea) => {
      const pnl = takenIdeaPnl(idea, input.transactions, input.currentPrices[idea.symbol] ?? null);
      return { realised: sum.realised + pnl.realised, unrealised: sum.unrealised + pnl.unrealised };
    },
    { realised: 0, unrealised: 0 }
  );
  const pnl = totals.realised + totals.unrealised;
  return {
    count: takenIdeas.length,
    realisedInr: roundInr(totals.realised),
    unrealisedInr: roundInr(totals.unrealised),
    pnlInr: roundInr(pnl),
    roiPercent: costInr > 0 ? roundInr((pnl / costInr) * 100) : null,
  };
}

function summarisePaper(ideas: AccountabilityIdea[], input: AccountabilityInput): PaperSummary {
  const paperPnls = ideas
    .map((idea) => paperPnlForIdea(idea, input.currentPrices[idea.symbol] ?? null))
    .filter((value): value is number => value !== null);
  return {
    label: 'hypothetical',
    budgetPerIdeaInr: HYPOTHETICAL_BUDGET_PER_IDEA_INR,
    ideaCount: paperPnls.length,
    pnlInr: roundInr(paperPnls.reduce((sum, value) => sum + value, 0)),
  };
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

function summariseBySource(input: AccountabilityInput, runSpendInr: number): SourceBreakdown[] {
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
      ...summariseOutcomes(ideas),
      taken: summariseTaken(ideas, input, costInr),
      paper: summarisePaper(ideas, input),
    };
  });
}

export function summariseAccountability(input: AccountabilityInput): AccountabilitySummary {
  const allTimeInr = input.runs.reduce((sum, run) => sum + run.costInr, 0);
  const thisMonthInr = input.runs
    .filter((run) => run.startedAt.getTime() >= input.monthStart.getTime())
    .reduce((sum, run) => sum + run.costInr, 0);
  const ideaCount = input.runs.reduce((sum, run) => sum + run.ideaCount, 0);

  return {
    aiSpend: {
      allTimeInr: roundInr(allTimeInr),
      thisMonthInr: roundInr(thisMonthInr),
      runCount: input.runs.length,
      ideaCount,
      costPerIdeaInr: ideaCount > 0 ? roundInr(allTimeInr / ideaCount) : null,
    },
    taken: summariseTaken(input.ideas, input, allTimeInr),
    paper: summarisePaper(input.ideas, input),
    bySource: summariseBySource(input, allTimeInr),
  };
}
