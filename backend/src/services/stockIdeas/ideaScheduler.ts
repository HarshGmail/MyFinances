import { ObjectId } from 'mongodb';
import config from '../../config';
import database from '../../database';
import logger from '../../utils/logger';
import { runIdeasForUser } from './ideaRunner';
import { evaluateOpenIdeas } from './ideaTracker';
import { nextWeekdayRunAt } from './nseClock';
import { startPriceTriggerChecker } from './priceTriggerChecker';

export const IDEAS_RUN_HOUR = 16;
export const IDEAS_RUN_MINUTE = 15;

export async function listUsersWithStocks(): Promise<ObjectId[]> {
  const db = database.getDb();
  const [stockUsers, watchlistUsers] = await Promise.all([
    db.collection('stocks').distinct('userId'),
    db.collection('stockWatchlists').distinct('userId'),
  ]);
  const uniqueIds = new Set([...stockUsers, ...watchlistUsers].map((id) => String(id)));
  return [...uniqueIds].map((id) => new ObjectId(id));
}

export async function runDailyIdeaJob(): Promise<void> {
  const startedAt = Date.now();
  logger.info('Daily stock idea job started');
  const userIds = await listUsersWithStocks();
  let failedUsers = 0;
  for (const userId of userIds) {
    try {
      await runIdeasForUser(userId, 'scheduled');
    } catch (err) {
      failedUsers += 1;
      logger.error({ err, userId: userId.toString() }, 'Stock idea run failed for user');
    }
  }
  const tracker = await evaluateOpenIdeas();
  logger.info(
    { users: userIds.length, failedUsers, ...tracker, durationMs: Date.now() - startedAt },
    'Daily stock idea job finished'
  );
}

function scheduleNextDailyJob(): void {
  const now = new Date();
  const runAt = nextWeekdayRunAt(now, IDEAS_RUN_HOUR, IDEAS_RUN_MINUTE);
  logger.info({ runAt: runAt.toISOString() }, 'Next stock idea job scheduled');
  setTimeout(() => {
    runDailyIdeaJob()
      .catch((err) => logger.error({ err }, 'Daily stock idea job crashed'))
      .finally(scheduleNextDailyJob);
  }, runAt.getTime() - now.getTime());
}

export function startIdeaScheduler(): void {
  if (!config.IDEAS_SCHEDULER_ENABLED) {
    logger.info('Stock idea scheduler is off (set IDEAS_SCHEDULER=on to enable)');
    return;
  }
  scheduleNextDailyJob();
  startPriceTriggerChecker();
}
