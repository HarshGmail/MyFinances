'use client';

import { useMemo } from 'react';
import Highcharts from 'highcharts';
import HighchartsReact from 'highcharts-react-official';
import { useStockFullProfile } from '@myfinances/core/api/query/stocks';
import type { StockIdea } from '@myfinances/core/types';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppStore } from '@/store/useAppStore';
import { extractChartData } from '@/app/stocks/detail/[symbol]/chartTransforms';
import { buildIdeaChartOptions } from './ideaChartOptions';
import {
  CHART_UNAVAILABLE_TEXT,
  IDEA_CHART_HEIGHT_PX,
  IDEA_CHART_INTERVAL,
  IDEA_CHART_RANGE,
} from './ideaConstants';

interface IdeaChartProps {
  idea: StockIdea;
}

export function IdeaChart({ idea }: IdeaChartProps) {
  const { theme } = useAppStore();
  const { data: profile, isLoading } = useStockFullProfile(
    idea.symbol,
    IDEA_CHART_RANGE,
    IDEA_CHART_INTERVAL
  );

  const ohlc = useMemo(
    () => extractChartData(profile?.chartData?.chart?.result?.[0], false)?.ohlc ?? [],
    [profile]
  );

  const options = useMemo(
    () => (ohlc.length > 0 ? buildIdeaChartOptions({ ohlc, idea, theme }) : null),
    [ohlc, idea, theme]
  );

  if (isLoading) {
    return <Skeleton className="w-full rounded-md" style={{ height: IDEA_CHART_HEIGHT_PX }} />;
  }

  if (!options) {
    return (
      <div
        className="flex items-center justify-center text-sm text-muted-foreground"
        style={{ height: IDEA_CHART_HEIGHT_PX }}
      >
        {CHART_UNAVAILABLE_TEXT}
      </div>
    );
  }

  return <HighchartsReact highcharts={Highcharts} options={options} />;
}
