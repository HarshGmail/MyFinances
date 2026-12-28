import { describe, expect, it } from 'vitest';
import {
  addToWatchlist,
  normalizeSymbol,
  removeFromWatchlist,
  watchlistSymbols,
} from './watchlist.js';

describe('normalizeSymbol', () => {
  it('uppercases, trims and drops exchange suffixes', () => {
    expect(normalizeSymbol(' infy.ns ')).toBe('INFY');
    expect(normalizeSymbol('tcs.BO')).toBe('TCS');
    expect(normalizeSymbol('M&M')).toBe('M&M');
  });
});

describe('addToWatchlist', () => {
  it('appends new symbols after the existing ones', () => {
    expect(addToWatchlist(['INFY'], ['tcs', 'wipro.ns'])).toEqual(['INFY', 'TCS', 'WIPRO']);
  });

  it('does not duplicate symbols already present or repeated in the request', () => {
    expect(addToWatchlist(['INFY', 'TCS'], ['infy', 'HDFCBANK', 'hdfcbank.ns'])).toEqual([
      'INFY',
      'TCS',
      'HDFCBANK',
    ]);
  });

  it('ignores blank entries', () => {
    expect(addToWatchlist(['INFY'], ['  ', ''])).toEqual(['INFY']);
  });
});

describe('removeFromWatchlist', () => {
  it('drops only the requested symbols, matching case and suffix loosely', () => {
    expect(removeFromWatchlist(['INFY', 'TCS', 'WIPRO'], ['tcs.ns', 'wipro'])).toEqual(['INFY']);
  });

  it('leaves the list unchanged when nothing matches', () => {
    expect(removeFromWatchlist(['INFY'], ['TCS'])).toEqual(['INFY']);
  });

  it('can empty the list', () => {
    expect(removeFromWatchlist(['INFY'], ['INFY'])).toEqual([]);
  });
});

describe('watchlistSymbols', () => {
  it('reads symbols from backend entries and tolerates a missing list', () => {
    expect(watchlistSymbols([{ symbol: 'INFY' }, { symbol: 'TCS' }])).toEqual(['INFY', 'TCS']);
    expect(watchlistSymbols(undefined)).toEqual([]);
  });
});
