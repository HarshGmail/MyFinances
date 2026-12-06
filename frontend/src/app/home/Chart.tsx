'use client';

import { useMemo } from 'react';
import Highcharts from 'highcharts';
import HighchartsReact from 'highcharts-react-official';
import { useAppStore } from '@/store/useAppStore';

interface AssetClassBreakdownChartProps {
  investedData: number[];
  currentValueData: number[];
  categories: string[];
}

export default function AssetClassBreakdownChart({
  investedData,
  currentValueData,
  categories,
}: AssetClassBreakdownChartProps) {
  const { theme } = useAppStore();

  const barOptions = useMemo<Highcharts.Options>(() => {
    const isDark = theme === 'dark';
    const textColor = isDark ? '#fff' : '#18181b';
    const gridColor = isDark ? '#374151' : '#e5e7eb';
    const tooltipBackground = isDark ? '#1f2937' : 'rgba(255, 255, 255, 0.95)';
    return {
      chart: {
        type: 'column',
        backgroundColor: 'transparent',
        height: 400,
      },
      credits: {
        enabled: false,
      },
      title: {
        text: 'Portfolio Breakdown by Asset Class',
        style: { color: textColor },
      },
      xAxis: {
        categories,
        crosshair: true,
        labels: { style: { color: textColor } },
      },
      yAxis: {
        min: 0,
        title: {
          text: 'Amount (₹)',
          style: { color: textColor },
        },
        labels: {
          style: { color: textColor },
          formatter: function () {
            const value = this.value as number;
            if (value >= 100000) {
              return value / 100000 + ' lakh';
            }
            return value.toString();
          },
        },
        gridLineColor: gridColor,
      },
      tooltip: {
        shared: true,
        backgroundColor: tooltipBackground,
        borderColor: gridColor,
        style: { color: textColor, fontWeight: 'normal' },
        headerFormat: `<span style="font-size: 14px; color: ${textColor}; font-weight: 600">{point.key}</span><table>`,
        pointFormat:
          `<tr><td style="color:{series.color};padding:0;font-weight:600">{series.name}: </td>` +
          `<td style="padding:0;color:${textColor}"><b>₹{point.y:,.0f}</b></td></tr>`,
        footerFormat: '</table>',
        useHTML: true,
      },
      legend: {
        itemStyle: { color: textColor },
      },
      plotOptions: {
        column: {
          pointPadding: 0.2,
          borderWidth: 0,
          borderRadius: 4,
          groupPadding: 0.1,
        },
      },
      series: [
        {
          name: 'Invested',
          data: investedData,
          type: 'column',
          color: '#38bdf8', // sky-400
        },
        {
          name: 'Current Value',
          data: currentValueData,
          type: 'column',
          color: '#6366f1', // indigo-500
        },
      ],
      responsive: {
        rules: [
          {
            condition: { maxWidth: 500 },
            chartOptions: {
              legend: {
                align: 'center',
                verticalAlign: 'bottom',
                layout: 'horizontal',
              },
            },
          },
        ],
      },
    };
  }, [theme, categories, investedData, currentValueData]);

  return <HighchartsReact highcharts={Highcharts} options={barOptions} />;
}
