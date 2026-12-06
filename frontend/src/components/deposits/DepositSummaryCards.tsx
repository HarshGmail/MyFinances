import { useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DepositRow } from './depositKinds';
import { formatRupees } from './depositFormat';

interface DepositSummaryCardsProps {
  rows: DepositRow[];
  averageRateClassName: string;
}

function sumOf(rows: DepositRow[], pick: (row: DepositRow) => number): number {
  return rows.reduce((sum, row) => sum + pick(row), 0);
}

function SummaryCard({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string;
  valueClassName: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold ${valueClassName}`}>{value}</div>
      </CardContent>
    </Card>
  );
}

export function DepositSummaryCards({ rows, averageRateClassName }: DepositSummaryCardsProps) {
  const summary = useMemo(
    () => ({
      totalInvested: sumOf(rows, (row) => row.amountInvested),
      totalCurrentValue: sumOf(rows, (row) => row.currentValue),
      totalInterestEarned: sumOf(rows, (row) => row.currentInterest),
      averageRate: rows.length ? sumOf(rows, (row) => row.rateOfInterest) / rows.length : 0,
    }),
    [rows]
  );

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <SummaryCard
        label="Total Invested"
        value={formatRupees(summary.totalInvested)}
        valueClassName="text-blue-600"
      />
      <SummaryCard
        label="Current Value"
        value={formatRupees(summary.totalCurrentValue)}
        valueClassName="text-green-600"
      />
      <SummaryCard
        label="Interest Earned"
        value={formatRupees(summary.totalInterestEarned)}
        valueClassName="text-purple-600"
      />
      <SummaryCard
        label="Average Rate"
        value={`${summary.averageRate.toFixed(2)}%`}
        valueClassName={averageRateClassName}
      />
    </div>
  );
}
