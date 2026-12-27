import { ObjectId } from 'mongodb';
import database from '../../database';
import logger from '../../utils/logger';
import { StocksService } from '../stocksService';
import { evaluateIdea, IdeaAction, TrackedIdea } from './ideaEvaluation';
import { istDateString } from './nseClock';

const IDEAS_COLLECTION = 'stockIdeas';

interface OpenIdeaDoc extends TrackedIdea {
  _id: ObjectId;
  symbol: string;
}

export interface TrackerReport {
  evaluated: number;
  closed: number;
}

function trackedIdeaOf(doc: OpenIdeaDoc): TrackedIdea {
  return {
    action: doc.action as IdeaAction,
    entryLow: doc.entryLow,
    entryHigh: doc.entryHigh,
    target: doc.target,
    stop: doc.stop,
    priceAtIssue: doc.priceAtIssue,
    issuedOn: doc.issuedOn,
    horizonEndsOn: doc.horizonEndsOn,
  };
}

export async function evaluateOpenIdeas(now: Date = new Date()): Promise<TrackerReport> {
  const asOf = istDateString(now);
  const collection = database.getDb().collection(IDEAS_COLLECTION);
  const openIdeas = (await collection
    .find({ status: 'open' })
    .toArray()) as unknown as OpenIdeaDoc[];

  const bySymbol = new Map<string, OpenIdeaDoc[]>();
  for (const idea of openIdeas) {
    bySymbol.set(idea.symbol, [...(bySymbol.get(idea.symbol) ?? []), idea]);
  }

  const report: TrackerReport = { evaluated: 0, closed: 0 };
  for (const [symbol, ideas] of bySymbol) {
    const bars = await StocksService.fetchDailyBars(symbol);
    if (!bars) {
      logger.warn({ symbol }, 'Skipping idea evaluation without price history');
      continue;
    }
    for (const idea of ideas) {
      report.evaluated += 1;
      const outcome = evaluateIdea(trackedIdeaOf(idea), bars, asOf);
      if (!outcome) continue;
      await collection.updateOne(
        { _id: idea._id, status: 'open' },
        {
          $set: {
            status: outcome.status,
            closedAt: now,
            closedOn: outcome.closedOn,
            closePrice: outcome.closePrice,
          },
        }
      );
      report.closed += 1;
    }
  }
  return report;
}
