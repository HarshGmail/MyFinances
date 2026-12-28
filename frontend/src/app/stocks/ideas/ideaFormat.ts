import { formatCurrency, formatSignedPercent } from '@myfinances/core/calc/numbers';
import type { ApiError } from '@myfinances/core/api/client';
import type {
  StockCostAssumptions,
  StockIdea,
  StockIdeaAction,
  StockIdeaSource,
  StockTransaction,
} from '@myfinances/core/types';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import {
  ACTION_BADGE_CLASSNAMES,
  DATE_LABEL_FORMAT,
  EXTERNAL_SOURCE_FALLBACK_LABEL,
  FIXED_SOURCE_LABELS,
  HTTP_CONFLICT_STATUS,
  HTTP_TOO_MANY_REQUESTS_STATUS,
  LOSS_TEXT_CLASSNAME,
  LTCG_EXEMPTION_NOT_APPLIED_TEXT,
  NO_VALUE_TEXT,
  NOT_AVAILABLE_TEXT,
  NO_RESOLVED_IDEAS_TEXT,
  PROFIT_TEXT_CLASSNAME,
  RECENT_RUN_WINDOW_MS,
  RECENT_TRANSACTION_LIMIT,
  RUN_TIME_FORMAT,
  TRANSACTION_TYPE_LABELS,
} from './ideaConstants';

const EXCHANGE_SUFFIX_PATTERN = /\.(NS|BO|BSE|NSE|MCX)$/;

export type StockTransactionRecord = StockTransaction & { _id?: string };

export interface NseQuoteEntry {
  chart?: { result?: { meta?: { regularMarketPrice?: unknown } }[] };
}

export interface TakeOption {
  id: string;
  date: string;
  type: 'credit' | 'debit';
  shares: number;
  price: number;
}

export function formatRupee(value: number | null | undefined): string {
  return typeof value === 'number' ? formatCurrency(value) : NO_VALUE_TEXT;
}

export function formatRupeeRange(low: number, high: number): string {
  return `${formatRupee(low)} to ${formatRupee(high)}`;
}

export function formatSignedPercentOr(value: number | null, fallback: string): string {
  return typeof value === 'number' ? formatSignedPercent(value) : fallback;
}

export function formatDistanceFromPrice(level: number, currentPrice: number | null): string | null {
  if (currentPrice === null || currentPrice === 0) return null;
  return formatSignedPercent(((level - currentPrice) / currentPrice) * 100);
}

export function formatRewardRisk(value: number | null): string {
  return typeof value === 'number' ? `${value.toFixed(1)}:1` : NO_VALUE_TEXT;
}

export function formatHitRate(value: number | null): string {
  return typeof value === 'number' ? `${Math.round(value)}%` : NO_RESOLVED_IDEAS_TEXT;
}

export function formatCostPerIdea(value: number | null): string {
  return typeof value === 'number' ? formatCurrency(value) : NOT_AVAILABLE_TEXT;
}

export function formatDayLabel(iso: string): string {
  return format(parseISO(iso), DATE_LABEL_FORMAT);
}

export function formatRunStartedAt(iso: string, now: Date = new Date()): string {
  const startedAt = parseISO(iso);
  const isRecent = now.getTime() - startedAt.getTime() < RECENT_RUN_WINDOW_MS;
  return isRecent
    ? formatDistanceToNow(startedAt, { addSuffix: true })
    : format(startedAt, RUN_TIME_FORMAT);
}

export function refreshesLeftLabel(count: number): string {
  return count === 1 ? '1 refresh left today' : `${count} refreshes left today`;
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  const message = (error as Partial<ApiError> | null)?.message;
  return message || fallback;
}

export function refreshFailureMessage(error: unknown): string {
  const status = (error as Partial<ApiError> | null)?.status;
  if (status === HTTP_CONFLICT_STATUS) {
    return apiErrorMessage(error, 'A run is already in progress. Try again when it finishes.');
  }
  if (status === HTTP_TOO_MANY_REQUESTS_STATUS) {
    return apiErrorMessage(error, "You have reached today's refresh limit. Try again tomorrow.");
  }
  return apiErrorMessage(error, 'Could not start a refresh. Try again shortly.');
}

export function currentPriceFor(
  quotes: Record<string, NseQuoteEntry | null> | undefined,
  symbol: string
): number | null {
  const price = quotes?.[symbol]?.chart?.result?.[0]?.meta?.regularMarketPrice;
  return typeof price === 'number' ? price : null;
}

export function ideaSymbols(ideas: StockIdea[]): string[] {
  return [...new Set(ideas.map((idea) => idea.symbol))];
}

export function toBaseSymbol(symbol: string): string {
  return symbol.trim().toUpperCase().replace(EXCHANGE_SUFFIX_PATTERN, '');
}

export function transactionIdOf(transaction: StockTransactionRecord): string {
  return transaction._id ?? transaction.id;
}

export function actionBadgeClassName(action: StockIdeaAction): string {
  return ACTION_BADGE_CLASSNAMES[action];
}

export function returnTextClassName(value: number | null): string {
  if (value === null || value === 0) return '';
  return value > 0 ? PROFIT_TEXT_CLASSNAME : LOSS_TEXT_CLASSNAME;
}

export function takeOptionsForIdea(
  idea: StockIdea,
  transactions: StockTransactionRecord[] | undefined
): TakeOption[] {
  if (idea.suggestedTransactions.length > 0) {
    return idea.suggestedTransactions.map((suggestion) => ({
      id: suggestion.id,
      date: suggestion.date,
      type: suggestion.type,
      shares: suggestion.numOfShares,
      price: suggestion.marketPrice,
    }));
  }
  return (transactions ?? [])
    .filter((transaction) => transaction.stockName === idea.symbol)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, RECENT_TRANSACTION_LIMIT)
    .map((transaction) => ({
      id: transactionIdOf(transaction),
      date: transaction.date,
      type: transaction.type,
      shares: transaction.numOfShares,
      price: transaction.marketPrice,
    }));
}

export function transactionTypeLabel(type: 'credit' | 'debit'): string {
  return TRANSACTION_TYPE_LABELS[type];
}

export function dedupeSymbols(symbols: string[]): string[] {
  return [...new Set(symbols)];
}

export function ideaSourceLabel(source: StockIdeaSource, sourceModel: string | null): string {
  if (source !== 'external') return FIXED_SOURCE_LABELS[source];
  return sourceModel ? `From ${sourceModel}` : EXTERNAL_SOURCE_FALLBACK_LABEL;
}

export function formatBeatNifty(beatCount: number, comparedCount: number): string {
  return comparedCount > 0 ? `${beatCount} of ${comparedCount}` : NO_VALUE_TEXT;
}

function formatBrokerage(flatInr: number, percent: number): string {
  if (flatInr === 0 && percent === 0) return 'Brokerage Rs 0';
  return `Brokerage lower of Rs ${flatInr} or ${percent}% per order`;
}

export function costAssumptionLines(assumptions: StockCostAssumptions): string[] {
  return [
    formatBrokerage(assumptions.brokerageFlatInrPerOrder, assumptions.brokeragePercentPerOrder),
    `STT ${assumptions.sttDeliveryPercent}% on buy and sell, stamp duty ${assumptions.stampDutyBuyPercent}% on buy`,
    `Exchange ${assumptions.exchangeChargePercent}% and SEBI ${assumptions.sebiFeePercent}% of turnover, GST ${assumptions.gstPercentOnBrokerageAndExchangeFees}% on brokerage and fees`,
    `DP charge Rs ${assumptions.dpChargeInrPerSell} per sell`,
    `Tax: STCG ${assumptions.stcgPercent}% up to ${assumptions.longTermAfterMonths} months, LTCG ${assumptions.ltcgPercent}% after, plus ${assumptions.cessPercentOnTax}% cess`,
    `Paper position Rs ${assumptions.paperPositionInr} per idea`,
    assumptions.ltcgExemptionApplied ? '' : LTCG_EXEMPTION_NOT_APPLIED_TEXT,
    assumptions.benchmark,
  ].filter((line) => line.length > 0);
}
