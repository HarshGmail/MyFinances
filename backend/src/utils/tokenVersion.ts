import { Document, ObjectId } from 'mongodb';
import database from '../database';

const TOKEN_VERSION_CACHE_TTL_MS = 30 * 1000;

type TokenVersionLoader = (userId: string) => Promise<number | null>;

interface CachedTokenVersion {
  version: number | null;
  expiresAt: number;
}

export function createTokenVersionCache(
  load: TokenVersionLoader,
  ttlMs: number,
  now: () => number = Date.now
) {
  const entries = new Map<string, CachedTokenVersion>();

  function dropExpiredEntries(currentTime: number) {
    for (const [userId, entry] of entries) {
      if (entry.expiresAt <= currentTime) entries.delete(userId);
    }
  }

  return {
    async get(userId: string): Promise<number | null> {
      const currentTime = now();
      const cached = entries.get(userId);
      if (cached && cached.expiresAt > currentTime) return cached.version;
      const version = await load(userId);
      dropExpiredEntries(currentTime);
      entries.set(userId, { version, expiresAt: currentTime + ttlMs });
      return version;
    },
    invalidate(userId: string) {
      entries.delete(userId);
    },
  };
}

export function storedTokenVersion(user: Document): number {
  return typeof user.tokenVersion === 'number' ? user.tokenVersion : 0;
}

async function loadTokenVersion(userId: string): Promise<number | null> {
  if (!ObjectId.isValid(userId)) return null;
  const user = await database
    .getDb()
    .collection('users')
    .findOne({ _id: new ObjectId(userId) }, { projection: { tokenVersion: 1 } });
  return user ? storedTokenVersion(user) : null;
}

const tokenVersionCache = createTokenVersionCache(loadTokenVersion, TOKEN_VERSION_CACHE_TTL_MS);

export function getCurrentTokenVersion(userId: string): Promise<number | null> {
  return tokenVersionCache.get(userId);
}

export async function setPasswordAndRevokeSessions(
  userId: ObjectId,
  hashedPassword: string
): Promise<number> {
  const updated = await database
    .getDb()
    .collection('users')
    .findOneAndUpdate(
      { _id: userId },
      { $set: { password: hashedPassword, updatedAt: new Date() }, $inc: { tokenVersion: 1 } },
      { returnDocument: 'after', projection: { tokenVersion: 1 } }
    );
  tokenVersionCache.invalidate(userId.toString());
  return updated ? storedTokenVersion(updated) : 0;
}
