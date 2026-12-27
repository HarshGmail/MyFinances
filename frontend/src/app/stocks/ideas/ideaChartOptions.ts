import type Highcharts from 'highcharts';
import type { OHLCPoint } from '@/app/stocks/detail/[symbol]/chartIndicators';
import type { StockIdea } from '@myfinances/core/types';
import { formatRupee } from './ideaFormat';
import {
  IDEA_CHART_COLORS,
  IDEA_CHART_FONT_SIZE,
  IDEA_CHART_GRID_COLORS,
  IDEA_CHART_HEIGHT_PX,
  IDEA_CHART_TEXT_COLORS,
} from './ideaConstants';

const OHLC_TIME_INDEX = 0;
const OHLC_CLOSE_INDEX = 4;
const CHART_LINE_WIDTH = 2;
const LEVEL_LINE_WIDTH = 1.5;
const LEVEL_LABEL_OFFSET_X = -4;
const ENTRY_LABEL_OFFSET_X = 4;

export type ChartTheme = 'light' | 'dark';

export interface BuildIdeaChartArgs {
  ohlc: OHLCPoint[];
  idea: StockIdea;
  theme: ChartTheme;
}

export function toClosePoints(ohlc: OHLCPoint[]): [number, number][] {
  return ohlc.map((point) => [point[OHLC_TIME_INDEX], point[OHLC_CLOSE_INDEX]]);
}

function levelPlotLine(
  value: number,
  label: string,
  color: string
): Highcharts.YAxisPlotLinesOptions {
  return {
    value,
    color,
    width: LEVEL_LINE_WIDTH,
    dashStyle: 'ShortDash',
    zIndex: 3,
    label: {
      text: label,
      align: 'right',
      x: LEVEL_LABEL_OFFSET_X,
      style: { color, fontSize: IDEA_CHART_FONT_SIZE },
    },
  };
}

function buildLevelPlotLines(idea: StockIdea): Highcharts.YAxisPlotLinesOptions[] {
  const targetLine = levelPlotLine(
    idea.target,
    `Target ${formatRupee(idea.target)}`,
    IDEA_CHART_COLORS.target
  );
  if (idea.stop === null) return [targetLine];
  return [
    targetLine,
    levelPlotLine(idea.stop, `Stop ${formatRupee(idea.stop)}`, IDEA_CHART_COLORS.stop),
  ];
}

function buildEntryPlotBand(idea: StockIdea, textColor: string): Highcharts.YAxisPlotBandsOptions {
  return {
    from: idea.entryLow,
    to: idea.entryHigh,
    color: IDEA_CHART_COLORS.entryBand,
    zIndex: 1,
    label: {
      text: 'Entry zone',
      align: 'left',
      x: ENTRY_LABEL_OFFSET_X,
      style: { color: textColor, fontSize: IDEA_CHART_FONT_SIZE },
    },
  };
}

export function buildIdeaChartOptions({
  ohlc,
  idea,
  theme,
}: BuildIdeaChartArgs): Highcharts.Options {
  const isDark = theme === 'dark';
  const textColor = isDark ? IDEA_CHART_TEXT_COLORS.dark : IDEA_CHART_TEXT_COLORS.light;
  const gridColor = isDark ? IDEA_CHART_GRID_COLORS.dark : IDEA_CHART_GRID_COLORS.light;

  return {
    chart: {
      backgroundColor: 'transparent',
      height: IDEA_CHART_HEIGHT_PX,
      style: { fontFamily: 'inherit' },
    },
    title: { text: '' },
    credits: { enabled: false },
    legend: { enabled: false },
    xAxis: {
      type: 'datetime',
      lineColor: gridColor,
      tickColor: gridColor,
      labels: { style: { color: textColor, fontSize: IDEA_CHART_FONT_SIZE } },
    },
    yAxis: {
      title: { text: '' },
      gridLineColor: gridColor,
      labels: { style: { color: textColor, fontSize: IDEA_CHART_FONT_SIZE } },
      plotLines: buildLevelPlotLines(idea),
      plotBands: [buildEntryPlotBand(idea, textColor)],
    },
    tooltip: {
      xDateFormat: '%d %b %Y',
      valuePrefix: '₹',
      valueDecimals: 2,
    },
    series: [
      {
        type: 'line',
        name: idea.symbol,
        data: toClosePoints(ohlc),
        color: IDEA_CHART_COLORS.price,
        lineWidth: CHART_LINE_WIDTH,
        marker: { enabled: false },
      },
    ],
  };
}
