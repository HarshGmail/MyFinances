import { IdeaAction, IdeaStatus, BUY_ACTIONS } from './ideaEvaluation';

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

export interface AccountabilitySummary {
  aiSpend: {
    allTimeInr: number;
    thisMonthInr: number;
    runCount: number;
    ideaCount: number;
    costPerIdeaInr: number | null;
  };
  taken: {
    count: number;
    realisedInr: number;
    unrealisedInr: number;
    pnlInr: number;
    roiPercent: number | null;
  };
  paper: {
    label: 'hypothetical';
    budgetPerIdeaInr: number;
    ideaCount: number;
    pnlInr: number;
  };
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

export function summariseAccountability(input: AccountabilityInput): AccountabilitySummary {
  const allTimeInr = input.runs.reduce((sum, run) => sum + run.costInr, 0);
  const thisMonthInr = input.runs
    .filter((run) => run.startedAt.getTime() >= input.monthStart.getTime())
    .reduce((sum, run) => sum + run.costInr, 0);
  const ideaCount = input.runs.reduce((sum, run) => sum + run.ideaCount, 0);

  const takenIdeas = input.ideas.filter((idea) => idea.takenTransactionIds.length > 0);
  const taken = takenIdeas.reduce(
    (totals, idea) => {
      const pnl = takenIdeaPnl(idea, input.transactions, input.currentPrices[idea.symbol] ?? null);
      return {
        realised: totals.realised + pnl.realised,
        unrealised: totals.unrealised + pnl.unrealised,
      };
    },
    { realised: 0, unrealised: 0 }
  );
  const takenPnl = taken.realised + taken.unrealised;

  const paperPnls = input.ideas
    .map((idea) => paperPnlForIdea(idea, input.currentPrices[idea.symbol] ?? null))
    .filter((value): value is number => value !== null);

  return {
    aiSpend: {
      allTimeInr: roundInr(allTimeInr),
      thisMonthInr: roundInr(thisMonthInr),
      runCount: input.runs.length,
      ideaCount,
      costPerIdeaInr: ideaCount > 0 ? roundInr(allTimeInr / ideaCount) : null,
    },
    taken: {
      count: takenIdeas.length,
      realisedInr: roundInr(taken.realised),
      unrealisedInr: roundInr(taken.unrealised),
      pnlInr: roundInr(takenPnl),
      roiPercent: allTimeInr > 0 ? roundInr((takenPnl / allTimeInr) * 100) : null,
    },
    paper: {
      label: 'hypothetical',
      budgetPerIdeaInr: HYPOTHETICAL_BUDGET_PER_IDEA_INR,
      ideaCount: paperPnls.length,
      pnlInr: roundInr(paperPnls.reduce((sum, value) => sum + value, 0)),
    },
  };
}
