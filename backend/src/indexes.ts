import { Collection, CreateIndexesOptions, Db, IndexSpecification } from 'mongodb';
import logger from './utils/logger';
import { USER_EMAIL_COLLATION } from './utils/userEmail';

const PRICE_CACHE_KEY_INDEX = 'key_1';

async function createIndexOrLog(
  collection: Collection,
  keys: IndexSpecification,
  options: CreateIndexesOptions = {}
): Promise<void> {
  try {
    await collection.createIndex(keys, options);
  } catch (err) {
    logger.error(
      { err, collection: collection.collectionName, keys, options },
      'Failed to create index — the server keeps running without it; resolve the conflicting data and restart'
    );
  }
}

async function existingIndexes(collection: Collection) {
  try {
    return await collection.indexes();
  } catch {
    return [];
  }
}

async function purgeDuplicatePriceCacheKeys(priceCache: Collection): Promise<void> {
  const duplicateKeys = await priceCache
    .aggregate<{
      _id: unknown;
    }>([{ $group: { _id: '$key', count: { $sum: 1 } } }, { $match: { count: { $gt: 1 } } }])
    .toArray();
  if (duplicateKeys.length === 0) return;
  await priceCache.deleteMany({ key: { $in: duplicateKeys.map((entry) => entry._id) } });
  logger.warn({ count: duplicateKeys.length }, 'Purged duplicated priceCache keys');
}

async function ensureUniquePriceCacheKey(db: Db): Promise<void> {
  const priceCache = db.collection('priceCache');
  try {
    const current = (await existingIndexes(priceCache)).find(
      (index) => index.name === PRICE_CACHE_KEY_INDEX
    );
    if (current && !current.unique) {
      await purgeDuplicatePriceCacheKeys(priceCache);
      await priceCache.dropIndex(PRICE_CACHE_KEY_INDEX);
    }
  } catch (err) {
    logger.error({ err }, 'Failed to replace the non-unique priceCache key index');
    return;
  }
  await createIndexOrLog(priceCache, { key: 1 }, { unique: true, name: PRICE_CACHE_KEY_INDEX });
}

export async function ensureSecurityIndexes(db: Db): Promise<void> {
  const users = db.collection('users');

  await createIndexOrLog(
    users,
    { email: 1 },
    { unique: true, name: 'email_unique_ci', collation: USER_EMAIL_COLLATION }
  );

  await createIndexOrLog(
    users,
    { ingestSenderEmail: 1 },
    {
      unique: true,
      name: 'ingestSenderEmail_unique',
      partialFilterExpression: { ingestSenderEmail: { $type: 'string' } },
    }
  );

  await createIndexOrLog(db.collection('passwordResetTokens'), { tokenHash: 1 }, { unique: true });

  await createIndexOrLog(
    db.collection('emailIntegrations'),
    { userId: 1, email: 1 },
    { unique: true }
  );

  await createIndexOrLog(db.collection('pushSubscriptions'), { userId: 1, endpoint: 1 });

  await createIndexOrLog(db.collection('expoPushTokens'), { userId: 1, token: 1 });

  await ensureUniquePriceCacheKey(db);
}
