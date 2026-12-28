const EXCHANGE_SUFFIX_PATTERN = /\.(NS|BO|BSE|NSE|MCX)$/;

export function normalizeSymbol(raw: string): string {
  return raw.trim().toUpperCase().replace(EXCHANGE_SUFFIX_PATTERN, '');
}

function uniqueNormalized(symbols: string[]): string[] {
  return [...new Set(symbols.map(normalizeSymbol).filter((symbol) => symbol.length > 0))];
}

export function addToWatchlist(current: string[], toAdd: string[]): string[] {
  return uniqueNormalized([...current, ...toAdd]);
}

export function removeFromWatchlist(current: string[], toRemove: string[]): string[] {
  const removed = new Set(uniqueNormalized(toRemove));
  return uniqueNormalized(current).filter((symbol) => !removed.has(symbol));
}

export function watchlistSymbols(entries: { symbol: string }[] | undefined): string[] {
  return (entries ?? []).map((entry) => entry.symbol);
}
