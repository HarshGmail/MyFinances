import { useMemo } from 'react';
import Highcharts from 'highcharts';
import HighchartsReact from 'highcharts-react-official';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAppStore } from '@/store/useAppStore';
import { DepositRow } from './depositKinds';

const SERIES_COLORS = [
  '#FF6B6B',
  '#4ECDC4',
  '#45B7D1',
  '#FFA07A',
  '#98D8C8',
  '#F7DC6F',
  '#BB8FCE',
  '#85C1E9',
  '#F8C471',
  '#82E0AA',
];

const CHART_HEIGHT = 500;

interface DepositTimelineChartProps {
  rows: DepositRow[];
  singular: string;
  growthSubtitle: string;
  timelineDescription: string;
}

export function DepositTimelineChart({
  rows,
  singular,
  growthSubtitle,
  timelineDescription,
}: DepositTimelineChartProps) {
  const { theme } = useAppStore();

  const chartOptions = useMemo<Highcharts.Options>(() => {
    const isDark = theme === 'dark';
    const textColor = isDark ? '#fff' : '#374151';
    const mutedColor = isDark ? '#d1d5db' : '#6b7280';
    const gridColor = isDark ? '#374151' : '#e5e7eb';
    const axisLineColor = isDark ? '#4b5563' : '#d1d5db';

    return {
      chart: {
        type: 'line',
        height: CHART_HEIGHT,
        backgroundColor: 'transparent',
        style: { fontFamily: 'inherit' },
      },
      title: {
        text: `${singular} Growth Timeline`,
        style: { fontSize: '18px', fontWeight: 'bold', color: textColor },
      },
      subtitle: { text: growthSubtitle, style: { color: mutedColor } },
      xAxis: {
        type: 'datetime',
        title: { text: 'Timeline', style: { color: textColor } },
        labels: { style: { color: mutedColor } },
        gridLineWidth: 1,
        gridLineColor: gridColor,
        lineColor: axisLineColor,
      },
      yAxis: {
        title: { text: 'Amount (₹)', style: { color: textColor } },
        labels: {
          style: { color: mutedColor },
          formatter: function () {
            return '₹' + Highcharts.numberFormat(this.value as number, 0);
          },
        },
        gridLineWidth: 1,
        gridLineColor: gridColor,
      },
      tooltip: {
        shared: false,
        backgroundColor: isDark ? '#1f2937' : 'rgba(255, 255, 255, 0.95)',
        borderColor: axisLineColor,
        borderRadius: 8,
        shadow: true,
        useHTML: true,
        style: { color: textColor },
        formatter: function () {
          return `<b style="color: ${textColor}">${this.series.name}</b><br/>
                  <b>${Highcharts.dateFormat('%e %b %Y', this.x as number)}</b><br/>
                  Amount: <b>₹${Highcharts.numberFormat(this.y as number, 2)}</b>`;
        },
      },
      legend: {
        enabled: true,
        align: 'center',
        verticalAlign: 'bottom',
        layout: 'horizontal',
        itemStyle: { fontSize: '12px', color: mutedColor },
        itemHoverStyle: { color: textColor },
      },
      plotOptions: {
        line: {
          animation: { duration: 1000 },
          marker: { enabled: true, radius: 4 },
          states: { hover: { lineWidth: 4 } },
        },
      },
      series: rows.map((row, index) => ({
        type: 'line',
        name: row.name,
        data: row.timeline,
        color: SERIES_COLORS[index % SERIES_COLORS.length],
        lineWidth: 3,
        marker: { enabled: true, radius: 4 },
      })),
      credits: { enabled: false },
    };
  }, [rows, singular, growthSubtitle, theme]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{singular} Timeline</CardTitle>
        <p className="text-sm text-muted-foreground">{timelineDescription}</p>
      </CardHeader>
      <CardContent>
        <HighchartsReact highcharts={Highcharts} options={chartOptions} />
      </CardContent>
    </Card>
  );
}
