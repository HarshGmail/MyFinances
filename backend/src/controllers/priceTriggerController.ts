import { Request, Response } from 'express';
import { ObjectId } from 'mongodb';
import database from '../database';
import { createTriggerSchema, updateTriggerSchema } from '../schemas/priceTriggers';
import { isObjectIdString } from '../schemas/stockIdeas';
import { getUserFromRequest } from '../utils/jwtHelpers';
import logger from '../utils/logger';
import { PriceTriggerDoc, TRIGGERS_COLLECTION } from '../services/stockIdeas/priceTriggerChecker';

const LIST_LIMIT = 100;

function requireUserId(req: Request, res: Response): ObjectId | null {
  const user = getUserFromRequest(req);
  if (!user || !user.userId) {
    res.status(401).json({ success: false, message: 'Authentication required' });
    return null;
  }
  return new ObjectId(user.userId);
}

function triggerView(trigger: PriceTriggerDoc) {
  return {
    id: trigger._id.toString(),
    symbol: trigger.symbol,
    direction: trigger.direction,
    price: trigger.price,
    action: trigger.action,
    note: trigger.note,
    status: trigger.status,
    repeatEveryMinutes: trigger.repeatEveryMinutes,
    maxRepeats: trigger.maxRepeats,
    repeatCount: trigger.repeatCount,
    createdAt: trigger.createdAt,
    firedAt: trigger.firedAt,
    firedPrice: trigger.firedPrice,
    acknowledgedAt: trigger.acknowledgedAt,
    lastNotifiedAt: trigger.lastNotifiedAt,
  };
}

function invalidIdResponse(res: Response) {
  res.status(400).json({ success: false, message: 'Invalid trigger id' });
}

export async function listPriceTriggers(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const triggers = (await database
      .getDb()
      .collection(TRIGGERS_COLLECTION)
      .find({ userId, status: { $ne: 'cancelled' } })
      .sort({ createdAt: -1 })
      .limit(LIST_LIMIT)
      .toArray()) as unknown as PriceTriggerDoc[];
    res.status(200).json({ success: true, data: triggers.map(triggerView) });
  } catch (error) {
    logger.error({ err: error }, 'List price triggers error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function createPriceTrigger(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const parsed = createTriggerSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ success: false, message: 'Invalid trigger', issues: parsed.error.issues });
      return;
    }
    const now = new Date();
    const doc = {
      ...parsed.data,
      userId,
      status: 'armed',
      repeatCount: 0,
      createdAt: now,
      firedAt: null,
      firedPrice: null,
      acknowledgedAt: null,
      lastNotifiedAt: null,
    };
    const result = await database.getDb().collection(TRIGGERS_COLLECTION).insertOne(doc);
    res.status(201).json({
      success: true,
      data: triggerView({ ...doc, _id: result.insertedId } as unknown as PriceTriggerDoc),
    });
  } catch (error) {
    logger.error({ err: error }, 'Create price trigger error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function updatePriceTrigger(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const triggerId = req.params.id;
    if (!isObjectIdString(triggerId)) return invalidIdResponse(res);
    const parsed = updateTriggerSchema.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      res.status(400).json({ success: false, message: 'Invalid trigger update' });
      return;
    }
    const collection = database.getDb().collection(TRIGGERS_COLLECTION);
    const existing = (await collection.findOne({
      _id: new ObjectId(triggerId),
      userId,
    })) as unknown as PriceTriggerDoc | null;
    if (!existing) {
      res.status(404).json({ success: false, message: 'Trigger not found' });
      return;
    }
    if (existing.status !== 'armed') {
      res.status(409).json({ success: false, message: 'Only armed triggers can be edited' });
      return;
    }
    await collection.updateOne({ _id: existing._id, userId }, { $set: parsed.data });
    res.status(200).json({ success: true, data: triggerView({ ...existing, ...parsed.data }) });
  } catch (error) {
    logger.error({ err: error }, 'Update price trigger error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function cancelPriceTrigger(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const triggerId = req.params.id;
    if (!isObjectIdString(triggerId)) return invalidIdResponse(res);
    const result = await database
      .getDb()
      .collection(TRIGGERS_COLLECTION)
      .updateOne(
        { _id: new ObjectId(triggerId), userId, status: { $in: ['armed', 'firing'] } },
        { $set: { status: 'cancelled' } }
      );
    if (result.matchedCount === 0) {
      res.status(404).json({ success: false, message: 'Active trigger not found' });
      return;
    }
    res.status(200).json({ success: true, message: 'Trigger cancelled' });
  } catch (error) {
    logger.error({ err: error }, 'Cancel price trigger error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function acknowledgePriceTrigger(req: Request, res: Response) {
  try {
    const userId = requireUserId(req, res);
    if (!userId) return;
    const triggerId = req.params.id;
    if (!isObjectIdString(triggerId)) return invalidIdResponse(res);
    const collection = database.getDb().collection(TRIGGERS_COLLECTION);
    const trigger = (await collection.findOne({
      _id: new ObjectId(triggerId),
      userId,
    })) as unknown as PriceTriggerDoc | null;
    if (!trigger) {
      res.status(404).json({ success: false, message: 'Trigger not found' });
      return;
    }
    if (trigger.status === 'acknowledged') {
      res.status(200).json({ success: true, message: 'Trigger already acknowledged' });
      return;
    }
    if (trigger.status !== 'firing') {
      res.status(409).json({ success: false, message: 'Only firing triggers can be acknowledged' });
      return;
    }
    await collection.updateOne(
      { _id: trigger._id, userId, status: 'firing' },
      { $set: { status: 'acknowledged', acknowledgedAt: new Date() } }
    );
    res.status(200).json({ success: true, message: 'Trigger acknowledged' });
  } catch (error) {
    logger.error({ err: error }, 'Acknowledge price trigger error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}
