import { BUY_ACTIONS, IdeaAction, IdeaStatus, signedReturnPercent } from './ideaEvaluation';
import { NiftySeries, niftyReturnPercent } from './niftyBenchmark';
import { paperNetReturnPercent, TradingCostSettings } from './tradingCosts';

export interface BenchmarkIdeaInput {
  action: IdeaAction;
  status: IdeaStatus;
  priceAtIssue: number;
  closePrice: number | null;
  issuedOn: string;
  closedOn: string | null;
}

export interface BenchmarkContext {
  nifty: NiftySeries | null;
  settings: TradingCostSettings;
  todayOn: string;
  currentPrice: number | null;
}

export interface IdeaBenchmarkFields {
  netReturnPercent: number | null;
  niftyReturnPercent: number | null;
  alphaPercent: number | null;
  grossAlphaPercent: number | null;
}

const NO_BENCHMARK: IdeaBenchmarkFields = {
  netReturnPercent: null,
  niftyReturnPercent: null,
  alphaPercent: null,
  grossAlphaPercent: null,
};

function isBuyAction(action: IdeaAction): boolean {
  return (BUY_ACTIONS as readonly string[]).includes(action);
}

function difference(left: number | null, right: number | null): number | null {
  return left === null || right === null ? null : left - right;
}

export function ideaBenchmarkFields(
  idea: BenchmarkIdeaInput,
  context: BenchmarkContext
): IdeaBenchmarkFields {
  const isOpen = idea.status === 'open';
  const exitPrice = isOpen ? context.currentPrice : idea.closePrice;
  const exitOn = isOpen ? context.todayOn : (idea.closedOn ?? context.todayOn);
  const netReturnPercent = paperNetReturnPercent(
    {
      action: idea.action,
      priceAtIssue: idea.priceAtIssue,
      exitPrice,
      issuedOn: idea.issuedOn,
      exitOn,
    },
    context.settings
  );
  if (netReturnPercent === null) return NO_BENCHMARK;
  if (!isBuyAction(idea.action)) return { ...NO_BENCHMARK, netReturnPercent };
  const niftyReturn = niftyReturnPercent(context.nifty, idea.issuedOn, exitOn);
  const grossReturn = signedReturnPercent(idea.action, idea.priceAtIssue, exitPrice);
  return {
    netReturnPercent,
    niftyReturnPercent: niftyReturn,
    alphaPercent: difference(netReturnPercent, niftyReturn),
    grossAlphaPercent: difference(grossReturn, niftyReturn),
  };
}
