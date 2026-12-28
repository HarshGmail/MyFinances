'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { StockIdea } from '@myfinances/core/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BulletList, NewsLinks } from './IdeaDetails';
import { IdeaChart } from './IdeaChart';
import { IdeaLevels } from './IdeaLevels';
import { IdeaTriggerButtons } from './IdeaTriggerButtons';
import { TakenDialog } from './TakenDialog';
import { actionBadgeClassName, formatDayLabel, formatRupee, ideaSourceLabel } from './ideaFormat';
import { COMPUTED_LEVELS_NOTE } from './ideaConstants';

interface IdeaCardProps {
  idea: StockIdea;
  currentPrice: number | null;
}

export function IdeaCard({ idea, currentPrice }: IdeaCardProps) {
  const [isChartOpen, setIsChartOpen] = useState(false);
  const [isTakeDialogOpen, setIsTakeDialogOpen] = useState(false);
  const isTaken = idea.takenTransactionIds.length > 0;

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="text-lg break-words">{idea.symbol}</CardTitle>
          <CardDescription className="break-words">{idea.name}</CardDescription>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant="outline" className={actionBadgeClassName(idea.action)}>
            {idea.action}
          </Badge>
          <span className="text-sm font-semibold">
            {currentPrice === null ? 'Price unavailable' : formatRupee(currentPrice)}
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="secondary">Confidence: {idea.confidence}</Badge>
          <span className="text-muted-foreground break-words">Horizon: {idea.horizon}</span>
          <Badge variant="outline">{ideaSourceLabel(idea.source, idea.sourceModel)}</Badge>
          {isTaken && <Badge variant="default">Taken</Badge>}
        </div>

        {idea.source === 'levels' && (
          <p className="text-xs text-muted-foreground">{COMPUTED_LEVELS_NOTE}</p>
        )}

        <IdeaLevels idea={idea} currentPrice={currentPrice} />

        <div className="space-y-4">
          <BulletList title="Thesis" items={idea.thesis} />
          <BulletList title="Risks" items={idea.risks} />
          <NewsLinks news={idea.news} />
        </div>

        <p className="text-xs text-muted-foreground">
          Issued {formatDayLabel(idea.issuedAt)} at {formatRupee(idea.priceAtIssue)}
        </p>

        <IdeaTriggerButtons idea={idea} />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <Button variant="outline" size="sm" onClick={() => setIsTakeDialogOpen(true)}>
            I took this
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={isChartOpen}
            onClick={() => setIsChartOpen((open) => !open)}
          >
            Chart
            <ChevronDown className={`transition-transform ${isChartOpen ? 'rotate-180' : ''}`} />
          </Button>
        </div>

        {isChartOpen && <IdeaChart idea={idea} />}
      </CardContent>

      <TakenDialog idea={idea} open={isTakeDialogOpen} onOpenChange={setIsTakeDialogOpen} />
    </Card>
  );
}
