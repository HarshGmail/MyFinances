import { ObjectId } from 'mongodb';
import config from '../../config';
import database from '../../database';
import logger from '../../utils/logger';
import { PushPayload, sendPush } from '../pushService';
import { StocksService } from '../stocksService';
import { isNseSessionOpen } from './nseClock';
import {
  hasCrossed,
  isRepeatDue,
  RepeatState,
  TriggerDirection,
  TriggerStatus,
} from './triggerRules';

export const CHECK_INTERVAL_MS = 60 * 1000;
export const TRIGGERS_COLLECTION = 'priceTriggers';
const TRIGGER_TAG_PREFIX = 'price-trigger';
const ACK_PATH = '/api/stocks/triggers';
const ACK_ACTION = 'ack';
const OPEN_ACTION = 'open';
const ACK_ACTION_TITLE = "I've seen it";
const OPEN_ACTION_TITLE = 'Open';
const ALERT_URL = '/stocks/ideas';
const NO_NOTE_BODY = 'Price crossed your level.';
const INR_MAX_FRACTION_DIGITS = 2;

export interface PriceTriggerDoc {
  _id: ObjectId;
  userId: ObjectId;
  symbol: string;
  direction: TriggerDirection;
  price: number;
  action: 'BUY' | 'SELL' | 'ALERT';
  note: string;
  status: TriggerStatus;
  repeatEveryMinutes: number;
  maxRepeats: number;
  repeatCount: number;
  createdAt: Date;
  firedAt: Date | null;
  firedPrice: number | null;
  acknowledgedAt: Date | null;
  lastNotifiedAt: Date | null;
}

export function formatInr(value: number): string {
  return value.toLocaleString('en-IN', { maximumFractionDigits: INR_MAX_FRACTION_DIGITS });
}

export function triggerAlertPayload(trigger: PriceTriggerDoc, price: number): PushPayload {
  const triggerId = trigger._id.toString();
  return {
    title: `${trigger.action} trigger: ${trigger.symbol} ₹${formatInr(price)} (${trigger.direction} ₹${formatInr(trigger.price)})`,
    body: trigger.note || NO_NOTE_BODY,
    url: ALERT_URL,
    tag: `${TRIGGER_TAG_PREFIX}-${triggerId}`,
    urgent: true,
    requireInteraction: true,
    actions: [
      { action: ACK_ACTION, title: ACK_ACTION_TITLE },
      { action: OPEN_ACTION, title: OPEN_ACTION_TITLE },
    ],
    triggerId,
    ackUrl: `${config.API_PUBLIC_URL}${ACK_PATH}/${triggerId}/ack`,
  };
}

function repeatStateOf(trigger: PriceTriggerDoc): RepeatState {
  return {
    status: trigger.status,
    repeatEveryMinutes: trigger.repeatEveryMinutes,
    maxRepeats: trigger.maxRepeats,
    repeatCount: trigger.repeatCount,
    lastNotifiedAt: trigger.lastNotifiedAt,
  };
}

async function notifyTrigger(trigger: PriceTriggerDoc, price: number): Promise<void> {
  try {
    await sendPush(trigger.userId.toString(), triggerAlertPayload(trigger, price));
  } catch (err) {
    logger.warn({ err, triggerId: trigger._id.toString() }, 'Price trigger push failed');
  }
}

async function resendFiringTriggers(now: Date, marketOpen: boolean): Promise<void> {
  const collection = database.getDb().collection(TRIGGERS_COLLECTION);
  const firing = (await collection
    .find({ status: 'firing' })
    .toArray()) as unknown as PriceTriggerDoc[];
  for (const trigger of firing) {
    if (!isRepeatDue(repeatStateOf(trigger), now, marketOpen)) continue;
    await collection.updateOne(
      { _id: trigger._id, status: 'firing' },
      { $inc: { repeatCount: 1 }, $set: { lastNotifiedAt: now } }
    );
    await notifyTrigger(trigger, trigger.firedPrice ?? trigger.price);
  }
}

async function fireCrossedTriggers(now: Date): Promise<void> {
  const collection = database.getDb().collection(TRIGGERS_COLLECTION);
  const armed = (await collection
    .find({ status: 'armed' })
    .toArray()) as unknown as PriceTriggerDoc[];
  if (!armed.length) return;

  const prices = await StocksService.fetchBatchPrices([
    ...new Set(armed.map((trigger) => trigger.symbol)),
  ]);
  for (const trigger of armed) {
    const price = prices[trigger.symbol];
    if (typeof price !== 'number' || !hasCrossed(trigger.direction, trigger.price, price)) {
      continue;
    }
    const result = await collection.updateOne(
      { _id: trigger._id, status: 'armed' },
      {
        $set: {
          status: 'firing',
          firedAt: now,
          firedPrice: price,
          lastNotifiedAt: now,
          repeatCount: 0,
        },
      }
    );
    if (result.modifiedCount === 0) continue;
    await notifyTrigger({ ...trigger, status: 'firing', firedPrice: price }, price);
  }
}

export async function checkPriceTriggers(now: Date = new Date()): Promise<void> {
  const marketOpen = isNseSessionOpen(now);
  await resendFiringTriggers(now, marketOpen);
  if (marketOpen) await fireCrossedTriggers(now);
}

let checkInProgress = false;

export function startPriceTriggerChecker(): void {
  setInterval(() => {
    if (checkInProgress) return;
    checkInProgress = true;
    checkPriceTriggers()
      .catch((err) => logger.error({ err }, 'Price trigger check failed'))
      .finally(() => {
        checkInProgress = false;
      });
  }, CHECK_INTERVAL_MS);
  logger.info({ intervalMs: CHECK_INTERVAL_MS }, 'Price trigger checker started');
}
