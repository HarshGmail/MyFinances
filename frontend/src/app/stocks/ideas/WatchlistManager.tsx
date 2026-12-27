'use client';

import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { useSaveStockWatchlistMutation } from '@myfinances/core/api/mutations/stockIdeas';
import { useStockWatchlistQuery } from '@myfinances/core/api/query/stockIdeas';
import { useSearchStockByNameQuery } from '@myfinances/core/api/query/stocks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { SEARCH_DEBOUNCE_MS, useDebouncedCallback } from '@/hooks/useDebouncedCallback';
import {
  WATCHLIST_MAX_SYMBOLS,
  WATCHLIST_NOTE_TEXT,
  WATCHLIST_SEARCH_MIN_LENGTH,
} from './ideaConstants';
import { apiErrorMessage, dedupeSymbols, toBaseSymbol } from './ideaFormat';

export function WatchlistManager() {
  const { data: entries, isLoading, isError } = useStockWatchlistQuery();
  const saveWatchlist = useSaveStockWatchlistMutation();

  const savedSymbols = useMemo(() => (entries ?? []).map((entry) => entry.symbol), [entries]);
  const [draftSymbols, setDraftSymbols] = useState<string[] | null>(null);
  const symbols = draftSymbols ?? savedSymbols;
  const isDirty = draftSymbols !== null;
  const isFull = symbols.length >= WATCHLIST_MAX_SYMBOLS;

  const [searchText, setSearchText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const updateSearchQuery = useDebouncedCallback(setSearchQuery, SEARCH_DEBOUNCE_MS);
  const trimmedSearch = searchText.trim();
  const isSearchReady =
    trimmedSearch.length > WATCHLIST_SEARCH_MIN_LENGTH && trimmedSearch === searchQuery;
  const { data: searchResults } = useSearchStockByNameQuery(searchQuery);

  const candidates = useMemo(
    () =>
      isSearchReady
        ? (searchResults ?? []).filter((result) => !symbols.includes(toBaseSymbol(result.symbol)))
        : [],
    [isSearchReady, searchResults, symbols]
  );

  const handleSearchChange = (value: string) => {
    setSearchText(value);
    updateSearchQuery(value.trim());
  };

  const addSymbol = (rawSymbol: string) => {
    const symbol = toBaseSymbol(rawSymbol);
    if (!symbol || symbols.includes(symbol) || isFull) return;
    setDraftSymbols([...symbols, symbol]);
    setSearchText('');
    setSearchQuery('');
  };

  const removeSymbol = (symbol: string) => {
    setDraftSymbols(symbols.filter((current) => current !== symbol));
  };

  const handleSave = () => {
    saveWatchlist.mutate(dedupeSymbols(symbols), {
      onSuccess: () => {
        setDraftSymbols(null);
        toast.success('Watchlist saved');
      },
      onError: (error) => toast.error(apiErrorMessage(error, 'Could not save the watchlist.')),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Watchlist</CardTitle>
        <CardDescription>{WATCHLIST_NOTE_TEXT}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-10 w-full rounded-md" />
        ) : isError ? (
          <p className="text-sm text-muted-foreground">Watchlist is unavailable right now.</p>
        ) : symbols.length === 0 ? (
          <p className="text-sm text-muted-foreground">No stocks on the watchlist yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {symbols.map((symbol) => (
              <li key={symbol}>
                <Badge variant="secondary" className="gap-1 py-0.5 pr-1 text-sm">
                  {symbol}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-6 p-0"
                    aria-label={`Remove ${symbol}`}
                    onClick={() => removeSymbol(symbol)}
                  >
                    <X />
                  </Button>
                </Badge>
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-2">
          <label htmlFor="watchlist-search" className="text-sm font-medium">
            Add a stock
          </label>
          <Input
            id="watchlist-search"
            placeholder="Search by company name"
            value={searchText}
            disabled={isFull}
            onChange={(event) => handleSearchChange(event.target.value)}
          />
          {isSearchReady && candidates.length > 0 && (
            <ul className="divide-y rounded-md border">
              {candidates.map((result) => (
                <li key={result.symbol}>
                  <button
                    type="button"
                    className="flex w-full min-w-0 flex-col items-start px-3 py-2 text-left text-sm hover:bg-muted"
                    onClick={() => addSymbol(result.symbol)}
                  >
                    <span className="font-medium">{toBaseSymbol(result.symbol)}</span>
                    <span className="w-full break-words text-xs text-muted-foreground">
                      {result.longname || result.shortname}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {isFull && (
            <p className="text-xs text-muted-foreground">
              The watchlist is full at {WATCHLIST_MAX_SYMBOLS} stocks.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className="text-xs text-muted-foreground">
            {symbols.length} of {WATCHLIST_MAX_SYMBOLS}
          </span>
          <div className="flex gap-2">
            {isDirty && (
              <Button variant="outline" size="sm" onClick={() => setDraftSymbols(null)}>
                Discard
              </Button>
            )}
            <Button size="sm" disabled={!isDirty || saveWatchlist.isPending} onClick={handleSave}>
              Save watchlist
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
