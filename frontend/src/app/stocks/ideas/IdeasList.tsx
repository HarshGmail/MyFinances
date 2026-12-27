'use client';

import { useMemo } from 'react';
import { useNseQuoteQuery } from '@myfinances/core/api/query/stocks';
import { useStockIdeasQuery } from '@myfinances/core/api/query/stockIdeas';
import type { StockIdeaStyle } from '@myfinances/core/types';
import { Skeleton } from '@/components/ui/skeleton';
import { IdeaCard } from './IdeaCard';
import { currentPriceFor, ideaSymbols } from './ideaFormat';
import { EMPTY_IDEAS_TEXT, IDEAS_LOAD_ERROR_TEXT } from './ideaConstants';

interface IdeasListProps {
  style: StockIdeaStyle;
}

export function IdeasList({ style }: IdeasListProps) {
  const { data, isLoading, isError } = useStockIdeasQuery(style);
  const ideas = useMemo(() => data?.ideas ?? [], [data]);
  const symbols = useMemo(() => ideaSymbols(ideas), [ideas]);
  const { data: quotes } = useNseQuoteQuery(symbols);

  if (isLoading) {
    return (
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton className="h-96 rounded-lg" />
        <Skeleton className="h-96 rounded-lg" />
      </div>
    );
  }

  if (isError) {
    return <p className="py-6 text-sm text-muted-foreground">{IDEAS_LOAD_ERROR_TEXT}</p>;
  }

  if (ideas.length === 0) {
    return <p className="py-6 text-sm text-muted-foreground">{EMPTY_IDEAS_TEXT}</p>;
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {ideas.map((idea) => (
        <IdeaCard key={idea.id} idea={idea} currentPrice={currentPriceFor(quotes, idea.symbol)} />
      ))}
    </div>
  );
}
