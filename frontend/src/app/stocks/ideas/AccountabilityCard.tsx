'use client';

import type { ReactNode } from 'react';
import { formatCurrency, formatSignedCurrency } from '@myfinances/core/calc/numbers';
import { useStockAccountabilityQuery } from '@myfinances/core/api/query/stockIdeas';
import type {
  StockAccountabilitySourceRow,
  StockAccountabilitySummary,
} from '@myfinances/core/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { IdeaStatBlock } from './IdeaStatBlock';
import {
  costAssumptionLines,
  formatBeatNifty,
  formatCostPerIdea,
  formatHitRate,
  formatRupee,
  ideaSourceLabel,
  formatSignedPercentOr,
  returnTextClassName,
} from './ideaFormat';
import {
  ASSUMPTIONS_TITLE,
  NET_RETURN_NOTE_TEXT,
  NIFTY_COMPARISON_NOTE_TEXT,
  NO_VALUE_TEXT,
  NOT_AVAILABLE_TEXT,
  PAPER_BUDGET_LABEL,
  PAPER_PNL_NOTE_TEXT,
  SOURCE_BREAKDOWN_NOTE,
  SOURCE_BREAKDOWN_TITLE,
} from './ideaConstants';

interface SummarySectionProps {
  title: string;
  children: ReactNode;
}

function SummaryGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">{children}</div>
  );
}

function SummarySection({ title, children }: SummarySectionProps) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function AiSpendSection({ summary }: { summary: StockAccountabilitySummary }) {
  const { aiSpend } = summary;
  return (
    <SummarySection title="AI spend">
      <SummaryGrid>
        <IdeaStatBlock label="All time" value={formatCurrency(aiSpend.allTimeInr)} />
        <IdeaStatBlock label="This month" value={formatCurrency(aiSpend.thisMonthInr)} />
        <IdeaStatBlock label="Runs" value={aiSpend.runCount} />
        <IdeaStatBlock label="Ideas produced" value={aiSpend.ideaCount} />
        <IdeaStatBlock label="Cost per idea" value={formatCostPerIdea(aiSpend.costPerIdeaInr)} />
      </SummaryGrid>
    </SummarySection>
  );
}

function niftyVerdictText(netVsNiftyInr: number | null): string | null {
  if (netVsNiftyInr === null) return null;
  const amount = formatCurrency(Math.abs(netVsNiftyInr));
  if (netVsNiftyInr === 0) return 'Net P&L matches the same money in Nifty.';
  return netVsNiftyInr > 0
    ? `Net P&L beat the same money in Nifty by ${amount}.`
    : `Net P&L lagged the same money in Nifty by ${amount}.`;
}

function TakenSection({ summary }: { summary: StockAccountabilitySummary }) {
  const { taken } = summary;
  const verdict = niftyVerdictText(taken.netVsNiftyInr);
  return (
    <SummarySection title="Ideas you took">
      <SummaryGrid>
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
          label="Gross P&L"
          value={formatSignedCurrency(taken.pnlInr)}
          valueClassName={returnTextClassName(taken.pnlInr)}
        />
        <IdeaStatBlock
          label="ROI"
          value={formatSignedPercentOr(taken.roiPercent, NOT_AVAILABLE_TEXT)}
          valueClassName={returnTextClassName(taken.roiPercent)}
        />
      </SummaryGrid>
      <SummaryGrid>
        <IdeaStatBlock label="Charges" value={formatCurrency(taken.chargesInr)} />
        <IdeaStatBlock label="Est. tax" value={formatCurrency(taken.estimatedTaxInr)} />
        <IdeaStatBlock
          label="Net P&L"
          value={formatSignedCurrency(taken.netPnlInr)}
          valueClassName={returnTextClassName(taken.netPnlInr)}
        />
        <IdeaStatBlock
          label="Same money in Nifty"
          value={
            taken.niftyPnlInr === null
              ? NOT_AVAILABLE_TEXT
              : formatSignedCurrency(taken.niftyPnlInr)
          }
          valueClassName={returnTextClassName(taken.niftyPnlInr)}
        />
      </SummaryGrid>
      {verdict ? <p className="text-xs text-muted-foreground">{verdict}</p> : null}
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
      <p className="text-sm text-muted-foreground break-words">
        After {formatCurrency(paper.chargesInr)} charges and {formatCurrency(paper.estimatedTaxInr)}{' '}
        estimated tax:{' '}
        <span className="font-semibold text-foreground">
          {formatSignedCurrency(paper.netPnlInr)}
        </span>
      </p>
      <p className="text-xs text-muted-foreground">{PAPER_PNL_NOTE_TEXT}</p>
    </section>
  );
}

function SourceRow({ row }: { row: StockAccountabilitySourceRow }) {
  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold break-words">
          {ideaSourceLabel(row.source, row.sourceModel)}
        </span>
        <span className="text-xs text-muted-foreground">{row.ideaCount} ideas</span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <IdeaStatBlock label="Hit rate" value={formatHitRate(row.hitRatePercent)} />
        <IdeaStatBlock
          label="Avg return"
          value={formatSignedPercentOr(row.averageReturnPercent, NO_VALUE_TEXT)}
          valueClassName={returnTextClassName(row.averageReturnPercent)}
        />
        <IdeaStatBlock
          label="Taken P&L"
          value={formatSignedCurrency(row.taken.pnlInr)}
          valueClassName={returnTextClassName(row.taken.pnlInr)}
        />
        <IdeaStatBlock
          label="Paper P&L"
          value={formatSignedCurrency(row.paper.pnlInr)}
          valueClassName={returnTextClassName(row.paper.pnlInr)}
        />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <IdeaStatBlock
          label="Net return"
          value={formatSignedPercentOr(row.averageNetReturnPercent, NO_VALUE_TEXT)}
          valueClassName={returnTextClassName(row.averageNetReturnPercent)}
        />
        <IdeaStatBlock
          label="Nifty return"
          value={formatSignedPercentOr(row.averageNiftyReturnPercent, NO_VALUE_TEXT)}
          valueClassName={returnTextClassName(row.averageNiftyReturnPercent)}
        />
        <IdeaStatBlock
          label="Alpha"
          value={formatSignedPercentOr(row.averageAlphaPercent, NO_VALUE_TEXT)}
          valueClassName={returnTextClassName(row.averageAlphaPercent)}
        />
        <IdeaStatBlock
          label="Beat Nifty"
          value={formatBeatNifty(row.beatNiftyCount, row.benchmarkComparedCount)}
        />
      </div>
    </div>
  );
}

function SourceBreakdownSection({ summary }: { summary: StockAccountabilitySummary }) {
  if (!summary.bySource.length) return null;
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold">{SOURCE_BREAKDOWN_TITLE}</h3>
      <p className="text-xs text-muted-foreground">{SOURCE_BREAKDOWN_NOTE}</p>
      <p className="text-xs text-muted-foreground">
        {NET_RETURN_NOTE_TEXT} {NIFTY_COMPARISON_NOTE_TEXT}
      </p>
      <div className="space-y-3">
        {summary.bySource.map((row) => (
          <SourceRow key={`${row.source}:${row.sourceModel ?? ''}`} row={row} />
        ))}
      </div>
    </section>
  );
}

function AssumptionsSection({ summary }: { summary: StockAccountabilitySummary }) {
  return (
    <details className="rounded-lg border p-3 text-xs text-muted-foreground">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">
        {ASSUMPTIONS_TITLE}
      </summary>
      <ul className="mt-2 list-disc space-y-1 pl-4 break-words">
        {costAssumptionLines(summary.costAssumptions).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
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
        <SourceBreakdownSection summary={data} />
        <HypotheticalSection summary={data} />
        <AssumptionsSection summary={data} />
      </CardContent>
    </Card>
  );
}
