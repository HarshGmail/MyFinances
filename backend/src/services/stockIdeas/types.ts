import { ObjectId } from 'mongodb';

export interface NewsHeadline {
  title: string;
  source: string;
  link: string;
  publishedAt: string;
}

export interface FundamentalsProfile {
  name: string;
  forwardPE: number | null;
  priceToBook: number | null;
  returnOnEquity: number | null;
  revenueGrowth: number | null;
  earningsGrowth: number | null;
  debtToEquity: number | null;
  analystTargetMean: number | null;
  analystTargetHigh: number | null;
  analystTargetLow: number | null;
  analystCount: number;
  fiftyTwoWeekHigh: number | null;
}

export interface SuggestedTransactionLink {
  id: string;
  type: 'credit' | 'debit';
  date: string;
  numOfShares: number;
  marketPrice: number;
}

export const EXTERNAL_SOURCE = 'external';

export type IdeaSource = 'ai' | 'levels' | typeof EXTERNAL_SOURCE;

export interface StockIdeaDoc {
  _id: ObjectId;
  userId: ObjectId;
  runId: ObjectId | null;
  symbol: string;
  name: string;
  style: 'swing' | 'longTerm';
  action: 'BUY' | 'ADD' | 'HOLD' | 'TRIM' | 'SELL';
  entryLow: number;
  entryHigh: number;
  target: number;
  stop: number | null;
  horizon: string;
  confidence: 'low' | 'medium' | 'high';
  thesis: string[];
  risks: string[];
  news: NewsHeadline[];
  source: IdeaSource;
  sourceModel?: string;
  issuedAt: Date;
  issuedOn: string;
  horizonEndsOn: string;
  priceAtIssue: number;
  status: 'open' | 'replaced' | 'target_hit' | 'stop_hit' | 'expired' | 'not_triggered';
  closedAt: Date | null;
  closedOn?: string;
  closePrice: number | null;
  takenTransactionIds: string[];
  attributedCostInr: number;
}

export interface IdeaRunDoc {
  _id: ObjectId;
  userId: ObjectId;
  trigger: 'manual' | 'scheduled';
  status: 'running' | 'succeeded' | 'failed';
  startedAt: Date;
  finishedAt: Date | null;
  aiEnabled: boolean;
  model: string | null;
  stocks: string[];
  ideaCount: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  costInr: number;
  errors: { symbol?: string; message: string }[];
  rejected: { symbol?: string; style?: string; action?: string; message: string }[];
}
