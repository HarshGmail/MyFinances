import { describe, expect, it } from 'vitest';
import { DELETE_ALL_INVALIDATES } from '../mutations/deleteAll';
import { PERSISTENT_QUERY_KEYS } from '../persistence';

const NOT_DELETED_BY_DELETE_ALL = new Set([
  'mutual-fund-info',
  'user-goals',
  'asset-targets',
  'user-profile',
  'safe-gold-rates',
  'crypto-prices',
  'mfapi-nav-latest',
]);

describe('delete-all invalidation', () => {
  const invalidatedRoots = new Set<string>(
    Object.values(DELETE_ALL_INVALIDATES).flatMap((keys) => keys.map((key) => key[0]))
  );

  it('refreshes every persisted query that a delete-all can change', () => {
    const missing = [...PERSISTENT_QUERY_KEYS].filter(
      (key) => !NOT_DELETED_BY_DELETE_ALL.has(key) && !invalidatedRoots.has(key)
    );
    expect(missing).toEqual([]);
  });

  it('refreshes the derived stock portfolio and capital gains after deleting stocks', () => {
    const stockRoots = DELETE_ALL_INVALIDATES.stocks.map((key) => key[0]);
    expect(stockRoots).toEqual(
      expect.arrayContaining(['stock-transactions', 'stocks-portfolio', 'capital-gains'])
    );
  });
});
