import { Request, Response } from 'express';
import { ObjectId } from 'mongodb';
import config from '../config';
import database from '../database';
import { getUserFromRequest } from '../utils/jwtHelpers';
import logger from '../utils/logger';
import {
  ideaStyleSchema,
  isObjectIdString,
  linkIdeaTransactionSchema,
  stockWatchlistSchema,
  submitIdeaSchema,
} from '../schemas/stockIdeas';
import { StocksService } from '../services/stocksService';
import { summariseAccountability } from '../services/stockIdeas/ideaAccountability';
import { submitExternalIdea, UnresolvedSymbolError } from '../services/stockIdeas/externalIdea';
import { executeIdeaRun, hasActiveRun, startIdeaRun } from '../services/stockIdeas/ideaRunner';
import { tradingCostSettingsFromConfig } from '../services/stockIdeas/costSettings';
import { ideaBenchmarkFields } from '../services/stockIdeas/ideaBenchmark';
import { istDateString, istMonthStart } from '../services/stockIdeas/nseClock';
import { loadNiftySeries } from '../services/stockIdeas/niftyBenchmark';
import {
  summariseTrackRecord,
  TrackRecordRow,
  signedReturnPercent,
} from '../services/stockIdeas/ideaEvaluation';
import { loadStockTransactions } from '../services/stockIdeas/userPositions';
import { IdeaRunDoc, StockIdeaDoc, SuggestedTransactionLink } from '../services/stockIdeas/types';

const WATCHLIST_COLLECTION = 'stockWatchlists';
const IDEAS_COLLECTION = 'stockIdeas';
const RUNS_COLLECTION = 'ideaRuns';
const STOCKS_COLLECTION = 'stocks';
const MANUAL_REFRESHES_PER_DAY = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const SUGGESTION_WINDOW_MS = 14 * DAY_MS;
const HISTORY_LIMIT = 100;
const RUN_OUTCOME_STATUSES = ['succeeded', 'failed'];
const BUYING_ACTIONS = new Set(['BUY', 'ADD']);
const SELLING_ACTIONS = new Set(['TRIM', 'SELL']);
const CLOSED_IDEA_STATUSES = new Set(['target_hit', 'stop_hit', 'expired', 'not_triggered']);

function requireUserId(req: Request, res: Response): ObjectId | null {
  const user = getUserFromRequest(req);
  if (!user || !user.userId) {
    res.status(401).json({ success: false, message: 'Authentication required' });
    return null;
  }
  return new ObjectId(user.userId);
}

function closedOnOf(idea: StockIdeaDoc): string | null {
  if (idea.closedOn) return idea.closedOn;
  return idea.closedAt ? istDateString(idea.closedAt) : null;
}

function rewardRiskOf(idea: StockIdeaDoc): number | null {
  if (!BUYING_ACTIONS.has(idea.action) || idea.stop === null) return null;
  const entryMid = (idea.entryLow + idea.entryHigh) / 2;
  const risk = entryMid - idea.stop;
  if (risk <= 0) return null;
  return Math.round(((idea.target - entryMid) / risk) * 100) / 100;
}

function ideaView(idea: StockIdeaDoc, suggestions: SuggestedTransactionLink[]) {
  return {
    id: idea._id.toString(),
    symbol: idea.symbol,
    name: idea.name,
    style: idea.style,
    action: idea.action,
    entryLow: idea.entryLow,
    entryHigh: idea.entryHigh,
    target: idea.target,
    stop: idea.stop,
    rewardRisk: rewardRiskOf(idea),
    horizon: idea.horizon,
    confidence: idea.confidence,
    thesis: idea.thesis,
    risks: idea.risks,
    news: idea.news,
    source: idea.source,
    sourceModel: idea.sourceModel ?? null,
    issuedAt: idea.issuedAt,
    priceAtIssue: idea.priceAtIssue,
    horizonEndsOn: idea.horizonEndsOn,
    status: idea.status,
    closedAt: idea.closedAt,
    closePrice: idea.closePrice,
    attributedCostInr: idea.attributedCostInr,
    takenTransactionIds: idea.takenTransactionIds,
    suggestedTransactions: suggestions,
  };
}

function runView(run: IdeaRunDoc | null) {
  if (!run) return null;
  return {
    id: run._id.toString(),
    trigger: run.trigger,
    status: run.status,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    stocks: run.stocks.length,
    ideaCount: run.ideaCount,
    costInr: run.costInr,
    errors: run.errors,
  };
}

function typeMatchesAction(action: string, type: 'credit' | 'debit'): boolean {
  if (BUYING_ACTIONS.has(action)) return type === 'credit';
  if (SELLING_ACTIONS.has(action)) return type === 'debit';
  return false;
}

async function suggestedTransactionsFor(
  userId: ObjectId,
  ideas: StockIdeaDoc[]
): Promise<Map<string, SuggestedTransactionLink[]>> {
  const suggestions = new Map<string, SuggestedTransactionLink[]>();
  if (!ideas.length) return suggestions;
  const earliestIssue = Math.min(...ideas.map((idea) => idea.issuedAt.getTime()));
  const transactions = await database
    .getDb()
    .collection(STOCKS_COLLECTION)
    .find({
      userId,
      stockName: { $in: [...new Set(ideas.map((idea) => idea.symbol))] },
      date: { $gte: new Date(earliestIssue) },
    })
    .toArray();

  for (const idea of ideas) {
    const issuedMs = idea.issuedAt.getTime();
    const matches = transactions
      .filter((tx) => {
        const txMs = new Date(tx.date).getTime();
        return (
          tx.stockName === idea.symbol &&
          typeMatchesAction(idea.action, tx.type) &&
          txMs >= issuedMs &&
          txMs <= issuedMs + SUGGESTION_WINDOW_MS &&
          !idea.takenTransactionIds.includes(tx._id.toString())
        );
      })
      .map((tx) => ({
        id: tx._id.toString(),
        type: tx.type as 'credit' | 'debit',
        date: new Date(tx.date).toISOString(),
        numOfShares: tx.numOfShares as number,
        marketPrice: tx.marketPrice as number,
      }));
    suggestions.set(idea._id.toString(), matches);
  }
  return suggestions;
}

async function countManualRunsLastDay(userId: ObjectId): Promise<number> {
  return database
    .getDb()
    .collection(RUNS_COLLECTION)
    .countDocuments({
      userId,
      trigger: 'manual',
      startedAt: { $gte: new Date(Date.now() - DAY_MS) },
    });
}

export async function getStockWatchlist(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const doc = await database.getDb().collection(WATCHLIST_COLLECTION).findOne({ userId });
    res.status(200).json({ success: true, data: { symbols: doc?.symbols ?? [] } });
  } catch (error) {
    logger.error({ err: error }, 'Fetch stock watchlist error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function saveStockWatchlist(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const parsed = stockWatchlistSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ success: false, message: 'Invalid watchlist', issues: parsed.error.issues });
      return;
    }
    const collection = database.getDb().collection(WATCHLIST_COLLECTION);
    const existing = await collection.findOne({ userId });
    const existingAddedAt = new Map<string, Date>(
      ((existing?.symbols ?? []) as { symbol: string; addedAt: Date }[]).map((entry) => [
        entry.symbol,
        entry.addedAt,
      ])
    );
    const now = new Date();
    const symbols = [...new Set(parsed.data.symbols)].map((symbol) => ({
      symbol,
      addedAt: existingAddedAt.get(symbol) ?? now,
    }));
    await collection.updateOne({ userId }, { $set: { symbols, updatedAt: now } }, { upsert: true });
    res.status(200).json({ success: true, data: { symbols } });
  } catch (error) {
    logger.error({ err: error }, 'Save stock watchlist error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function getStockIdeas(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const styleParam = req.query.style;
    const style = styleParam === undefined ? undefined : ideaStyleSchema.safeParse(styleParam);
    if (style && !style.success) {
      res.status(400).json({ success: false, message: 'style must be swing or longTerm' });
      return;
    }
    const filter = { userId, status: 'open', ...(style?.success ? { style: style.data } : {}) };
    const ideas = (await database
      .getDb()
      .collection(IDEAS_COLLECTION)
      .find(filter)
      .sort({ issuedAt: -1 })
      .toArray()) as unknown as StockIdeaDoc[];
    const suggestions = await suggestedTransactionsFor(userId, ideas);
    const lastRun = (await database
      .getDb()
      .collection(RUNS_COLLECTION)
      .find({ userId })
      .sort({ startedAt: -1 })
      .limit(1)
      .next()) as unknown as IdeaRunDoc | null;
    const usedToday = await countManualRunsLastDay(userId);

    res.status(200).json({
      success: true,
      data: {
        aiEnabled: Boolean(config.ANTHROPIC_API_KEY),
        ideas: ideas.map((idea) => ideaView(idea, suggestions.get(idea._id.toString()) ?? [])),
        lastRun: runView(lastRun),
        isRunning: lastRun?.status === 'running',
        refreshesRemaining: Math.max(0, MANUAL_REFRESHES_PER_DAY - usedToday),
      },
    });
  } catch (error) {
    logger.error({ err: error }, 'Fetch stock ideas error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function getStockIdeaHistory(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const ideas = (await database
      .getDb()
      .collection(IDEAS_COLLECTION)
      .find({ userId, status: { $ne: 'replaced' } })
      .sort({ closedAt: -1, issuedAt: -1 })
      .toArray()) as unknown as StockIdeaDoc[];
    const nifty = await loadNiftySeries();
    const benchmarkFor = (idea: StockIdeaDoc) =>
      ideaBenchmarkFields(
        { ...idea, closedOn: closedOnOf(idea) },
        {
          nifty,
          settings: tradingCostSettingsFromConfig(),
          todayOn: istDateString(new Date()),
          currentPrice: null,
        }
      );
    const rows: TrackRecordRow[] = ideas.map((idea) => ({
      style: idea.style,
      action: idea.action,
      status: idea.status,
      priceAtIssue: idea.priceAtIssue,
      closePrice: idea.closePrice,
      ...benchmarkFor(idea),
    }));
    const closed = ideas
      .filter((idea) => CLOSED_IDEA_STATUSES.has(idea.status))
      .slice(0, HISTORY_LIMIT)
      .map((idea) => ({
        ...ideaView(idea, []),
        returnPercent: signedReturnPercent(idea.action, idea.priceAtIssue, idea.closePrice),
        ...benchmarkFor(idea),
      }));

    res.status(200).json({
      success: true,
      data: {
        closed,
        openCount: ideas.filter((idea) => idea.status === 'open').length,
        stats: summariseTrackRecord(rows),
      },
    });
  } catch (error) {
    logger.error({ err: error }, 'Fetch stock idea history error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function getStockIdeaAccountability(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const now = new Date();
    const db = database.getDb();
    const runs = (await db
      .collection(RUNS_COLLECTION)
      .find({ userId, status: { $in: RUN_OUTCOME_STATUSES } })
      .toArray()) as unknown as IdeaRunDoc[];
    const ideas = (await db
      .collection(IDEAS_COLLECTION)
      .find({ userId, status: { $ne: 'replaced' } })
      .toArray()) as unknown as StockIdeaDoc[];
    const transactions = await loadStockTransactions(userId);
    const priceSymbols = [
      ...new Set(
        ideas
          .filter((idea) => idea.status === 'open' || idea.takenTransactionIds.length > 0)
          .map((idea) => idea.symbol)
      ),
    ];
    const currentPrices = priceSymbols.length
      ? await StocksService.fetchCurrentPrices(priceSymbols)
      : {};

    const nifty = await loadNiftySeries();

    const summary = summariseAccountability({
      now,
      monthStart: istMonthStart(now),
      runs: runs.map((run) => ({
        startedAt: run.startedAt,
        costInr: run.costInr,
        ideaCount: run.ideaCount,
      })),
      ideas: ideas.map((idea) => ({
        symbol: idea.symbol,
        source: idea.source,
        sourceModel: idea.sourceModel,
        action: idea.action,
        status: idea.status,
        priceAtIssue: idea.priceAtIssue,
        closePrice: idea.closePrice,
        issuedOn: idea.issuedOn,
        closedOn: closedOnOf(idea),
        takenTransactionIds: idea.takenTransactionIds,
      })),
      transactions,
      currentPrices,
      nifty,
      costSettings: tradingCostSettingsFromConfig(),
    });
    res.status(200).json({ success: true, data: summary });
  } catch (error) {
    logger.error({ err: error }, 'Fetch stock idea accountability error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function refreshStockIdeas(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    if (await hasActiveRun(userId)) {
      res.status(409).json({ success: false, message: 'A stock idea run is already in progress' });
      return;
    }
    const runId = await startIdeaRun(userId, 'manual');
    executeIdeaRun(runId, userId).catch((err) =>
      logger.error({ err, runId: runId.toString() }, 'Manual stock idea run crashed')
    );
    const usedToday = await countManualRunsLastDay(userId);
    res.status(202).json({
      success: true,
      data: {
        runId: runId.toString(),
        status: 'running',
        refreshesRemaining: Math.max(0, MANUAL_REFRESHES_PER_DAY - usedToday),
      },
    });
  } catch (error) {
    logger.error({ err: error }, 'Refresh stock ideas error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function submitStockIdea(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const parsed = submitIdeaSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ success: false, message: 'Invalid idea', issues: parsed.error.issues });
      return;
    }
    const idea = await submitExternalIdea(userId, parsed.data);
    res.status(201).json({ success: true, data: ideaView(idea, []) });
  } catch (error) {
    if (error instanceof UnresolvedSymbolError) {
      res.status(400).json({ success: false, message: error.message });
      return;
    }
    logger.error({ err: error }, 'Submit stock idea error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function linkIdeaTransaction(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const ideaId = req.params.id;
    if (!isObjectIdString(ideaId)) {
      res.status(400).json({ success: false, message: 'Invalid idea id' });
      return;
    }
    const parsed = linkIdeaTransactionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'transactionId is required' });
      return;
    }
    const db = database.getDb();
    const idea = await db
      .collection(IDEAS_COLLECTION)
      .findOne({ _id: new ObjectId(ideaId), userId });
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found' });
      return;
    }
    const transaction = await db
      .collection(STOCKS_COLLECTION)
      .findOne({ _id: new ObjectId(parsed.data.transactionId), userId });
    if (!transaction) {
      res.status(404).json({ success: false, message: 'Transaction not found' });
      return;
    }
    if (transaction.stockName !== idea.symbol) {
      res.status(422).json({ success: false, message: 'Transaction is for a different stock' });
      return;
    }
    await db
      .collection(IDEAS_COLLECTION)
      .updateOne(
        { _id: idea._id, userId },
        { $addToSet: { takenTransactionIds: parsed.data.transactionId } }
      );
    res.status(200).json({ success: true, message: 'Transaction linked to idea' });
  } catch (error) {
    logger.error({ err: error }, 'Link idea transaction error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function unlinkIdeaTransaction(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const { id: ideaId, transactionId } = req.params;
    if (!isObjectIdString(ideaId) || !isObjectIdString(transactionId)) {
      res.status(400).json({ success: false, message: 'Invalid id' });
      return;
    }
    const collection = database.getDb().collection(IDEAS_COLLECTION);
    const idea = (await collection.findOne({
      _id: new ObjectId(ideaId),
      userId,
    })) as unknown as StockIdeaDoc | null;
    if (!idea) {
      res.status(404).json({ success: false, message: 'Idea not found' });
      return;
    }
    await collection.updateOne(
      { _id: idea._id, userId },
      {
        $set: {
          takenTransactionIds: idea.takenTransactionIds.filter((id) => id !== transactionId),
        },
      }
    );
    res.status(200).json({ success: true, message: 'Transaction unlinked from idea' });
  } catch (error) {
    logger.error({ err: error }, 'Unlink idea transaction error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}
