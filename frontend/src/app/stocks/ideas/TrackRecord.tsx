'use client';

import { useStockIdeaHistoryQuery } from '@myfinances/core/api/query/stockIdeas';
import type { StockIdeaClosed, StockIdeaTrackStat } from '@myfinances/core/types';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { MobileDataCard, MobileDataMetric } from '@/components/custom/MobileDataCard';
import { IdeaStatBlock } from './IdeaStatBlock';
import {
  actionBadgeClassName,
  formatBeatNifty,
  formatDayLabel,
  formatHitRate,
  formatSignedPercentOr,
  returnTextClassName,
} from './ideaFormat';
import {
  CLOSED_IDEA_STATUS_LABELS,
  EMPTY_TRACK_RECORD_TEXT,
  NO_VALUE_TEXT,
  STOCK_IDEA_STYLE_TABS,
  STOCK_IDEA_STYLE_LABELS,
} from './ideaConstants';

function StyleStatsCard({ stat }: { stat: StockIdeaTrackStat }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {STOCK_IDEA_STYLE_LABELS[stat.style]}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="text-2xl font-bold break-words">{formatHitRate(stat.hitRatePercent)}</div>
        <div className="grid grid-cols-3 gap-3">
          <IdeaStatBlock
            label="Avg return"
            value={formatSignedPercentOr(stat.averageReturnPercent, NO_VALUE_TEXT)}
            valueClassName={returnTextClassName(stat.averageReturnPercent)}
          />
          <IdeaStatBlock
            label="After costs"
            value={formatSignedPercentOr(stat.averageNetReturnPercent, NO_VALUE_TEXT)}
            valueClassName={returnTextClassName(stat.averageNetReturnPercent)}
          />
          <IdeaStatBlock
            label="Nifty"
            value={formatSignedPercentOr(stat.averageNiftyReturnPercent, NO_VALUE_TEXT)}
            valueClassName={returnTextClassName(stat.averageNiftyReturnPercent)}
          />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <IdeaStatBlock
            label="Beat Nifty"
            value={formatBeatNifty(stat.beatNiftyCount, stat.benchmarkComparedCount)}
          />
          <IdeaStatBlock label="Resolved" value={stat.resolvedCount} />
          <IdeaStatBlock label="Open" value={stat.openCount} />
        </div>
      </CardContent>
    </Card>
  );
}

function ClosedIdeaCards({ closed }: { closed: StockIdeaClosed[] }) {
  return (
    <div className="space-y-3 md:hidden">
      {closed.map((idea) => (
        <MobileDataCard
          key={idea.id}
          title={`${idea.symbol} · ${idea.action}`}
          headline={formatSignedPercentOr(idea.returnPercent, NO_VALUE_TEXT)}
          subline={CLOSED_IDEA_STATUS_LABELS[idea.status]}
        >
          <MobileDataMetric label="Net">
            <span className={returnTextClassName(idea.netReturnPercent)}>
              {formatSignedPercentOr(idea.netReturnPercent, NO_VALUE_TEXT)}
            </span>
          </MobileDataMetric>
          <MobileDataMetric label="Nifty">
            {formatSignedPercentOr(idea.niftyReturnPercent, NO_VALUE_TEXT)}
          </MobileDataMetric>
          <MobileDataMetric label="vs Nifty">
            <span className={returnTextClassName(idea.alphaPercent)}>
              {formatSignedPercentOr(idea.alphaPercent, NO_VALUE_TEXT)}
            </span>
          </MobileDataMetric>
          <MobileDataMetric label="Style">{STOCK_IDEA_STYLE_LABELS[idea.style]}</MobileDataMetric>
          <MobileDataMetric label="Issued">{formatDayLabel(idea.issuedAt)}</MobileDataMetric>
          <MobileDataMetric label="Closed">
            {idea.closedAt ? formatDayLabel(idea.closedAt) : NO_VALUE_TEXT}
          </MobileDataMetric>
        </MobileDataCard>
      ))}
    </div>
  );
}

function ClosedIdeaTable({ closed }: { closed: StockIdeaClosed[] }) {
  return (
    <div className="hidden overflow-x-auto rounded-lg border md:block">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Symbol</TableHead>
            <TableHead>Style</TableHead>
            <TableHead>Action</TableHead>
            <TableHead>Issued</TableHead>
            <TableHead>Closed</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Return</TableHead>
            <TableHead className="text-right">Net</TableHead>
            <TableHead className="text-right">vs Nifty</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {closed.map((idea) => (
            <TableRow key={idea.id}>
              <TableCell className="font-medium">{idea.symbol}</TableCell>
              <TableCell>{STOCK_IDEA_STYLE_LABELS[idea.style]}</TableCell>
              <TableCell>
                <Badge variant="outline" className={actionBadgeClassName(idea.action)}>
                  {idea.action}
                </Badge>
              </TableCell>
              <TableCell>{formatDayLabel(idea.issuedAt)}</TableCell>
              <TableCell>{idea.closedAt ? formatDayLabel(idea.closedAt) : NO_VALUE_TEXT}</TableCell>
              <TableCell>{CLOSED_IDEA_STATUS_LABELS[idea.status]}</TableCell>
              <TableCell className={`text-right ${returnTextClassName(idea.returnPercent)}`}>
                {formatSignedPercentOr(idea.returnPercent, NO_VALUE_TEXT)}
              </TableCell>
              <TableCell className={`text-right ${returnTextClassName(idea.netReturnPercent)}`}>
                {formatSignedPercentOr(idea.netReturnPercent, NO_VALUE_TEXT)}
              </TableCell>
              <TableCell className={`text-right ${returnTextClassName(idea.alphaPercent)}`}>
                {formatSignedPercentOr(idea.alphaPercent, NO_VALUE_TEXT)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function TrackRecord() {
  const { data, isLoading, isError } = useStockIdeaHistoryQuery();

  if (isLoading) {
    return <Skeleton className="h-64 rounded-lg" />;
  }

  if (isError || !data) {
    return <p className="text-sm text-muted-foreground">Track record is unavailable right now.</p>;
  }

  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">Track record</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {STOCK_IDEA_STYLE_TABS.map((tab) => {
          const stat = data.stats.find((entry) => entry.style === tab.value);
          return stat ? <StyleStatsCard key={tab.value} stat={stat} /> : null;
        })}
      </div>

      {data.closed.length === 0 ? (
        <p className="text-sm text-muted-foreground">{EMPTY_TRACK_RECORD_TEXT}</p>
      ) : (
        <>
          <ClosedIdeaCards closed={data.closed} />
          <ClosedIdeaTable closed={data.closed} />
        </>
      )}
    </section>
  );
}
