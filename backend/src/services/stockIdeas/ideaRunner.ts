import Anthropic from '@anthropic-ai/sdk';
import { ObjectId } from 'mongodb';
import config from '../../config';
import database from '../../database';
import logger from '../../utils/logger';
import { sendPush } from '../pushService';
import { StocksService } from '../stocksService';
import { buildStockBrief } from './ideaBrief';
import { IDEA_MODEL, estimateCostUsd, requestIdeas, TokenUsage } from './aiIdeaReasoner';
import { istDateString, shiftIstDate } from './nseClock';
import { fetchRecentHeadlines } from './newsHeadlines';
import {
  currentHoldings,
  HoldingPosition,
  buildUniverse,
  loadStockTransactions,
  loadWatchlistSymbols,
} from './userPositions';
import {
  buildLongTermCandidate,
  buildSwingCandidate,
  buildTechnicalSnapshot,
  longTermEntryZone,
  LongTermCandidate,
  SwingCandidate,
  TechnicalSnapshot,
} from './tradeLevels';
import {
  IDEA_STYLES,
  IdeaStyle,
  AiIdea,
  longTermLevelPool,
  recordIdeasOutputSchema,
  swingLevelPool,
  validateAiOutput,
} from './ideaValidation';
import { FundamentalsProfile, NewsHeadline } from './types';

export type RunTrigger = 'manual' | 'scheduled';

const RUNS_COLLECTION = 'ideaRuns';
const IDEAS_COLLECTION = 'stockIdeas';
const SWING_HORIZON_DAYS = 56;
const LONG_TERM_HORIZON_MONTHS = 24;
const SWING_HORIZON_TEXT = '2 to 8 weeks';
const LONG_TERM_HORIZON_TEXT = '6 to 24 months';
const ACTIVE_RUN_STALE_MS = 30 * 60 * 1000;
const PUSH_SUMMARY_LIMIT = 4;
const ZERO_USAGE: TokenUsage = { inputTokens: 0, outputTokens: 0 };
const PRICE_FALLBACK_NOTE = 'Levels computed from price data only; AI reasoning is off.';

export interface IdeaDraft {
  symbol: string;
  style: IdeaStyle;
  action: string;
  entryLow: number;
  entryHigh: number;
  target: number;
  stop: number | null;
  horizon: string;
  confidence: 'low' | 'medium' | 'high';
  thesis: string[];
  risks: string[];
  news: NewsHeadline[];
  source: 'ai' | 'levels';
  priceAtIssue: number;
}

interface RunIssue {
  symbol?: string;
  style?: IdeaStyle;
  action?: string;
  message: string;
}

interface StockAssessment {
  ideas: IdeaDraft[];
  settledStyles: IdeaStyle[];
  rejected: RunIssue[];
  usage: TokenUsage;
  schemaError: string | null;
}

interface StockContext {
  symbol: string;
  name: string;
  snapshot: TechnicalSnapshot;
  swing: SwingCandidate | null;
  longTerm: LongTermCandidate;
  profile: FundamentalsProfile | null;
  holding: HoldingPosition | null;
  headlines: NewsHeadline[];
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function holdingBrief(context: StockContext) {
  if (!context.holding) return null;
  const { shares, averageCost } = context.holding;
  const unrealisedPercent =
    averageCost > 0 ? ((context.snapshot.lastClose - averageCost) / averageCost) * 100 : null;
  return { shares, averageCost, unrealisedPercent };
}

function levelsOnlyDrafts(context: StockContext): IdeaDraft[] {
  const action = context.holding ? 'ADD' : 'BUY';
  const drafts: IdeaDraft[] = [];
  const { swing, symbol, snapshot } = context;
  if (swing) {
    drafts.push({
      symbol,
      style: 'swing',
      action,
      entryLow: swing.entryLow,
      entryHigh: swing.entryHigh,
      target: swing.targets[0],
      stop: swing.stop,
      horizon: SWING_HORIZON_TEXT,
      confidence: 'low',
      thesis: [],
      risks: [PRICE_FALLBACK_NOTE],
      news: [],
      source: 'levels',
      priceAtIssue: snapshot.lastClose,
    });
  }
  const zone = longTermEntryZone(context.longTerm);
  if (zone && context.longTerm.analystMean !== null) {
    drafts.push({
      symbol,
      style: 'longTerm',
      action,
      entryLow: zone.entryLow,
      entryHigh: zone.entryHigh,
      target: context.longTerm.analystMean,
      stop: null,
      horizon: LONG_TERM_HORIZON_TEXT,
      confidence: 'low',
      thesis: [],
      risks: [PRICE_FALLBACK_NOTE],
      news: [],
      source: 'levels',
      priceAtIssue: snapshot.lastClose,
    });
  }
  return drafts;
}

function aiDraft(
  symbol: string,
  style: IdeaStyle,
  idea: AiIdea,
  headlines: NewsHeadline[],
  priceAtIssue: number
): IdeaDraft {
  return {
    symbol,
    style,
    action: idea.action,
    entryLow: idea.entryLow,
    entryHigh: idea.entryHigh,
    target: idea.target,
    stop: idea.stop,
    horizon: idea.horizon,
    confidence: idea.confidence,
    thesis: idea.thesis,
    risks: idea.risks,
    news: idea.newsUsed.map((index) => headlines[index]),
    source: 'ai',
    priceAtIssue,
  };
}

function coverageOf(profile: FundamentalsProfile | null) {
  return {
    targetMean: profile?.analystTargetMean ?? null,
    targetHigh: profile?.analystTargetHigh ?? null,
    targetLow: profile?.analystTargetLow ?? null,
    analystCount: profile?.analystCount ?? 0,
  };
}

async function assessStock(
  symbol: string,
  holding: HoldingPosition | null,
  client: Anthropic | null
): Promise<{ name: string; assessment: StockAssessment }> {
  const bars = await StocksService.fetchDailyBars(symbol);
  if (!bars) throw new Error('price history unavailable');
  const snapshot = buildTechnicalSnapshot(bars);
  if (!snapshot) throw new Error('not enough price history');

  const profile = await StocksService.fetchFundamentalsProfile(symbol);
  const name = profile?.name ?? symbol;
  const headlines = await fetchRecentHeadlines(symbol, name);
  const context: StockContext = {
    symbol,
    name,
    snapshot,
    swing: buildSwingCandidate(snapshot),
    longTerm: buildLongTermCandidate(coverageOf(profile)),
    profile,
    holding,
    headlines,
  };

  if (!client) {
    return {
      name,
      assessment: {
        ideas: levelsOnlyDrafts(context),
        settledStyles: [...IDEA_STYLES],
        rejected: [],
        usage: ZERO_USAGE,
        schemaError: null,
      },
    };
  }

  const swingLevels = swingLevelPool(snapshot, context.swing);
  const longTermLevels = longTermLevelPool(snapshot, context.longTerm);
  const brief = buildStockBrief({
    symbol,
    name,
    snapshot,
    swing: context.swing,
    longTerm: context.longTerm,
    fundamentals: profile,
    holding: holdingBrief(context),
    headlines,
    swingLevels,
    longTermLevels,
  });
  const { output, usage } = await requestIdeas(client, brief);
  const parsed = recordIdeasOutputSchema.safeParse(output);
  if (!parsed.success) {
    return {
      name,
      assessment: {
        ideas: [],
        settledStyles: [],
        rejected: [],
        usage,
        schemaError: 'model output did not match the idea schema',
      },
    };
  }

  const validated = validateAiOutput(
    parsed.data,
    { swing: swingLevels, longTerm: longTermLevels },
    headlines.length
  );
  const ideas = IDEA_STYLES.flatMap((style) => {
    const idea = validated.accepted[style];
    return idea ? [aiDraft(symbol, style, idea, headlines, snapshot.lastClose)] : [];
  });
  const settledStyles = IDEA_STYLES.filter(
    (style) => parsed.data[style] === null || validated.accepted[style] !== undefined
  );
  return {
    name,
    assessment: {
      ideas,
      settledStyles,
      rejected: validated.rejected.map((item) => ({
        symbol,
        style: item.style,
        action: item.action,
        message: item.reason,
      })),
      usage,
      schemaError: null,
    },
  };
}

function horizonEndsOn(style: IdeaStyle, issuedOn: string): string {
  return style === 'swing'
    ? shiftIstDate(issuedOn, { days: SWING_HORIZON_DAYS })
    : shiftIstDate(issuedOn, { months: LONG_TERM_HORIZON_MONTHS });
}

async function storeAssessment(
  userId: ObjectId,
  runId: ObjectId,
  symbol: string,
  name: string,
  assessment: StockAssessment,
  issuedAt: Date
): Promise<IdeaDraft[]> {
  const ideasCollection = database.getDb().collection(IDEAS_COLLECTION);
  const issuedOn = istDateString(issuedAt);
  for (const style of assessment.settledStyles) {
    await ideasCollection.updateMany(
      { userId, symbol, style, status: 'open' },
      { $set: { status: 'replaced', closedAt: issuedAt } }
    );
  }
  if (!assessment.ideas.length) return [];
  await ideasCollection.insertMany(
    assessment.ideas.map((draft) => ({
      ...draft,
      userId,
      runId,
      name,
      issuedAt,
      issuedOn,
      horizonEndsOn: horizonEndsOn(draft.style, issuedOn),
      status: 'open',
      closedAt: null,
      closePrice: null,
      takenTransactionIds: [],
      attributedCostInr: 0,
    }))
  );
  return assessment.ideas;
}

export function summariseActions(ideas: { action: string; symbol: string }[]): string {
  const listed = ideas
    .slice(0, PUSH_SUMMARY_LIMIT)
    .map((idea) => `${idea.action} ${idea.symbol}`)
    .join(', ');
  return ideas.length > PUSH_SUMMARY_LIMIT ? `${listed}, …` : listed;
}

export async function hasActiveRun(userId: ObjectId): Promise<boolean> {
  const active = await database
    .getDb()
    .collection(RUNS_COLLECTION)
    .findOne({
      userId,
      status: 'running',
      startedAt: { $gte: new Date(Date.now() - ACTIVE_RUN_STALE_MS) },
    });
  return active !== null;
}

export async function startIdeaRun(userId: ObjectId, trigger: RunTrigger): Promise<ObjectId> {
  const result = await database
    .getDb()
    .collection(RUNS_COLLECTION)
    .insertOne({
      userId,
      trigger,
      status: 'running',
      startedAt: new Date(),
      finishedAt: null,
      aiEnabled: Boolean(config.ANTHROPIC_API_KEY),
      model: config.ANTHROPIC_API_KEY ? IDEA_MODEL : null,
      stocks: [],
      ideaCount: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      costInr: 0,
      errors: [],
      rejected: [],
    });
  return result.insertedId;
}

export async function executeIdeaRun(runId: ObjectId, userId: ObjectId): Promise<void> {
  const runs = database.getDb().collection(RUNS_COLLECTION);
  const client = config.ANTHROPIC_API_KEY
    ? new Anthropic({ apiKey: config.ANTHROPIC_API_KEY })
    : null;
  const usage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  const errors: RunIssue[] = [];
  const rejected: RunIssue[] = [];
  const issuedIdeas: IdeaDraft[] = [];
  let stocks: string[] = [];
  let status: 'succeeded' | 'failed' = 'succeeded';

  try {
    const transactions = await loadStockTransactions(userId);
    const holdings = currentHoldings(transactions);
    const watchlist = await loadWatchlistSymbols(userId);
    stocks = buildUniverse([...holdings.keys()], watchlist, config.IDEAS_MAX_STOCKS);

    for (const symbol of stocks) {
      try {
        const { name, assessment } = await assessStock(
          symbol,
          holdings.get(symbol) ?? null,
          client
        );
        usage.inputTokens += assessment.usage.inputTokens;
        usage.outputTokens += assessment.usage.outputTokens;
        rejected.push(...assessment.rejected);
        if (assessment.schemaError) {
          errors.push({ symbol, message: assessment.schemaError });
          logger.warn({ symbol, runId }, 'Stock idea output rejected by schema');
          continue;
        }
        const stored = await storeAssessment(userId, runId, symbol, name, assessment, new Date());
        issuedIdeas.push(...stored);
        for (const item of assessment.rejected) {
          logger.info({ symbol, style: item.style, reason: item.message }, 'Stock idea dropped');
        }
      } catch (err) {
        errors.push({ symbol, message: messageOf(err) });
        logger.warn({ err, symbol, runId }, 'Stock idea assessment failed');
      }
    }
  } catch (err) {
    status = 'failed';
    errors.push({ message: messageOf(err) });
    logger.error({ err, runId }, 'Stock idea run failed');
  } finally {
    const costUsd = estimateCostUsd(usage, {
      inputPerMillionUsd: config.IDEAS_PRICE_INPUT_PER_MTOK_USD,
      outputPerMillionUsd: config.IDEAS_PRICE_OUTPUT_PER_MTOK_USD,
    });
    const costInr = costUsd * config.USD_INR;
    const ideaCount = issuedIdeas.length;
    if (ideaCount > 0) {
      await database
        .getDb()
        .collection(IDEAS_COLLECTION)
        .updateMany({ runId }, { $set: { attributedCostInr: costInr / ideaCount } });
    }
    await runs.updateOne(
      { _id: runId },
      {
        $set: {
          status,
          finishedAt: new Date(),
          stocks,
          ideaCount,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          costUsd,
          costInr,
          errors,
          rejected,
        },
      }
    );
    if (ideaCount > 0) {
      await notifyNewIdeas(userId, issuedIdeas);
    }
    logger.info(
      { runId, status, stocks: stocks.length, ideaCount, costInr },
      'Stock idea run finished'
    );
  }
}

async function notifyNewIdeas(userId: ObjectId, ideas: IdeaDraft[]): Promise<void> {
  try {
    await sendPush(userId.toString(), {
      title: `${ideas.length} new stock ideas: ${summariseActions(ideas)}`,
      body: 'Open Ved to see the entry, target and stop.',
      url: '/stocks/ideas',
      tag: 'stock-ideas',
    });
  } catch (err) {
    logger.warn({ err }, 'Stock idea push failed');
  }
}

export async function runIdeasForUser(userId: ObjectId, trigger: RunTrigger): Promise<void> {
  const runId = await startIdeaRun(userId, trigger);
  await executeIdeaRun(runId, userId);
}
