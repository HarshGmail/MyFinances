'use client';

import type { ReactNode } from 'react';
import { formatCurrency, formatSignedCurrency } from '@myfinances/core/calc/numbers';
import { useStockAccountabilityQuery } from '@myfinances/core/api/query/stockIdeas';
import type { StockAccountabilitySummary } from '@myfinances/core/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { IdeaStatBlock } from './IdeaStatBlock';
import {
  formatCostPerIdea,
  formatRupee,
  formatSignedPercentOr,
  returnTextClassName,
} from './ideaFormat';
import { NOT_AVAILABLE_TEXT, PAPER_BUDGET_LABEL, PAPER_PNL_NOTE_TEXT } from './ideaConstants';

interface SummarySectionProps {
  title: string;
  children: ReactNode;
}

function SummarySection({ title, children }: SummarySectionProps) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
        {children}
      </div>
    </section>
  );
}

function AiSpendSection({ summary }: { summary: StockAccountabilitySummary }) {
  const { aiSpend } = summary;
  return (
    <SummarySection title="AI spend">
      <IdeaStatBlock label="All time" value={formatCurrency(aiSpend.allTimeInr)} />
      <IdeaStatBlock label="This month" value={formatCurrency(aiSpend.thisMonthInr)} />
      <IdeaStatBlock label="Runs" value={aiSpend.runCount} />
      <IdeaStatBlock label="Ideas produced" value={aiSpend.ideaCount} />
      <IdeaStatBlock label="Cost per idea" value={formatCostPerIdea(aiSpend.costPerIdeaInr)} />
    </SummarySection>
  );
}

function TakenSection({ summary }: { summary: StockAccountabilitySummary }) {
  const { taken } = summary;
  return (
    <SummarySection title="Ideas you took">
      <IdeaStatBlock label="Taken" value={taken.count} />
      <IdeaStatBlock
        label="Realised P&L"
        value={formatSignedCurrency(taken.realisedInr)}
        valueClassName={returnTextClassName(taken.realisedInr)}
      />
      <IdeaStatBlock
        label="Unrealised P&L"
        value={formatSignedCurrency(taken.unrealisedInr)}
        valueClassName={returnTextClassName(taken.unrealisedInr)}
      />
      <IdeaStatBlock
        label="Total P&L"
        value={formatSignedCurrency(taken.pnlInr)}
        valueClassName={returnTextClassName(taken.pnlInr)}
      />
      <IdeaStatBlock
        label="ROI"
        value={formatSignedPercentOr(taken.roiPercent, NOT_AVAILABLE_TEXT)}
        valueClassName={returnTextClassName(taken.roiPercent)}
      />
    </SummarySection>
  );
}

function HypotheticalSection({ summary }: { summary: StockAccountabilitySummary }) {
  const { paper } = summary;
  return (
    <section className="space-y-3 rounded-lg border border-dashed p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{PAPER_BUDGET_LABEL}</Badge>
        <h3 className="text-sm font-semibold">If you had followed every idea</h3>
      </div>
      <p className="text-sm text-muted-foreground break-words">
        Paper P&L with {formatRupee(paper.budgetPerIdeaInr)} on each of {paper.ideaCount} ideas:{' '}
        <span className="font-semibold text-foreground">{formatSignedCurrency(paper.pnlInr)}</span>
      </p>
      <p className="text-xs text-muted-foreground">{PAPER_PNL_NOTE_TEXT}</p>
    </section>
  );
}

export function AccountabilityCard() {
  const { data, isLoading, isError } = useStockAccountabilityQuery();

  if (isLoading) {
    return <Skeleton className="h-96 rounded-lg" />;
  }

  if (isError || !data) {
    return (
      <p className="text-sm text-muted-foreground">Accountability is unavailable right now.</p>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Accountability</CardTitle>
        <CardDescription>
          What the AI has cost, and how the ideas you actually took have done.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <AiSpendSection summary={data} />
        <TakenSection summary={data} />
        <HypotheticalSection summary={data} />
      </CardContent>
    </Card>
  );
}
