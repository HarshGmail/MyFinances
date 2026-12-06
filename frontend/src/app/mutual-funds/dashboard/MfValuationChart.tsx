'use client';

import { useMemo } from 'react';
import Highcharts from 'highcharts/highstock';
import HighchartsReact from 'highcharts-react-official';
import { SeriesPoint } from '@myfinances/core/calc/mfValueSeries';
import { useAppStore } from '@/store/useAppStore';

export interface MfLineSeries {
  name: string;
  data: SeriesPoint[];
  type: 'line';
  color: string;
  dashStyle: 'Solid';
  marker: { enabled: boolean };
}

interface MfValuationChartProps {
  series: MfLineSeries[];
  title: string;
}

const CHART_HEIGHT = 400;

export default function MfValuationChart({ series, title }: MfValuationChartProps) {
  const theme = useAppStore((s) => s.theme);

  const chartOptions = useMemo(() => {
    const isDark = theme === 'dark';
    const rangeSelectorButtons = [
      { type: 'month', count: 1, text: '1m', title: 'View 1 month' },
      { type: 'month', count: 3, text: '3m', title: 'View 3 months' },
      { type: 'month', count: 6, text: '6m', title: 'View 6 months' },
      { type: 'ytd', text: 'YTD', title: 'View year to date' },
      { type: 'year', count: 1, text: '1y', title: 'View 1 year' },
      { type: 'all', text: 'All', title: 'View all' },
    ];
    return {
      chart: {
        type: 'line',
        backgroundColor: 'transparent',
        height: CHART_HEIGHT,
      },
      title: {
        text: title,
        style: { fontWeight: 600, fontSize: '1.1rem', color: isDark ? '#fff' : '#18181b' },
      },
      rangeSelector: {
        selected: 6,
        inputEnabled: false,
        buttons: rangeSelectorButtons,
        buttonTheme: {
          fill: isDark ? '#232323' : '#fff',
          stroke: isDark ? '#444' : '#ccc',
          style: {
            color: isDark ? '#fff' : '#18181b',
          },
          states: {
            hover: {
              fill: isDark ? '#333' : '#f0f0f0',
              style: { color: isDark ? '#fff' : '#18181b' },
            },
            select: {
              fill: isDark ? '#444' : '#e0e0e0',
              style: { color: isDark ? '#fff' : '#18181b' },
            },
          },
        },
        labelStyle: { color: isDark ? '#fff' : '#18181b' },
      },
      xAxis: {
        type: 'datetime',
        labels: { style: { color: isDark ? '#ccc' : '#18181b' } },
        lineColor: isDark ? '#444' : '#ccc',
        tickColor: isDark ? '#444' : '#ccc',
      },
      yAxis: {
        title: { text: 'Valuation (₹)', style: { color: isDark ? '#fff' : '#18181b' } },
        labels: {
          style: { color: isDark ? '#ccc' : '#18181b' },
          formatter: function (this: Highcharts.AxisLabelsFormatterContextObject) {
            return '₹' + this.value;
          },
        },
        min: 0,
        gridLineColor: isDark ? '#333' : '#e5e7eb', // dim grid lines in dark mode
      },
      tooltip: {
        shared: true,
        useHTML: true,
        formatter: function (this: unknown) {
          const self = this as {
            x: number;
            points?: { series: { name: string; color: string }; y: number }[];
          };
          let s = `<span style="font-size:1em;">${Highcharts.dateFormat('%d %b %Y', self.x)}</span><br/>`;
          (self.points || []).forEach((point) => {
            s += `<span style="color:${point.series.color};font-size:1.2em;">●</span> <span style="font-weight:500">${point.series.name}:</span> <b>₹${point.y?.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</b><br/>`;
          });
          return s;
        },
        backgroundColor: isDark ? '#18181b' : '#fff',
        style: { color: isDark ? '#fff' : '#18181b' },
        borderColor: isDark ? '#333' : '#ccc',
      },
      series,
      credits: { enabled: false },
      navigator: { enabled: false },
      scrollbar: { enabled: false },
      legend: {
        enabled: true,
        layout: 'horizontal',
        align: 'center',
        verticalAlign: 'bottom',
        itemStyle: {
          color: isDark ? '#fff' : '#18181b',
          fontWeight: 500,
        },
        symbolHeight: 12,
        symbolWidth: 12,
        symbolRadius: 6,
        itemMarginTop: 6,
        itemMarginBottom: 6,
      },
      plotOptions: {
        series: {
          events: {
            legendItemClick: function (this: Highcharts.Series) {
              const chart = this.chart;
              const visibleSeries = chart.series.filter((s) => s.visible);
              if (visibleSeries.length === 0) {
                // Only one series is visible and it's the clicked one: show all
                chart.series.forEach((s) => s.show());
              } else {
                // Hide all except the clicked one
                chart.series.forEach((s) => {
                  if (s === this) {
                    s.show();
                  } else {
                    s.hide();
                  }
                });
              }
              return false;
            },
          },
        },
      },
    };
  }, [series, title, theme]);

  return (
    <HighchartsReact
      highcharts={Highcharts}
      constructorType="stockChart"
      options={chartOptions}
      containerProps={{ style: { height: CHART_HEIGHT } }}
    />
  );
}
