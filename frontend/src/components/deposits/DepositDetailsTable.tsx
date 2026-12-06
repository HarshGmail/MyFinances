import { Edit3, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MobileDataCard, MobileDataMetric } from '@/components/custom/MobileDataCard';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DepositRow } from './depositKinds';
import { formatRupees, formatWholeRupees } from './depositFormat';

interface DepositDetailsTableProps {
  rows: DepositRow[];
  singular: string;
  abbreviation: string;
  rateSuffix: string;
  tableDescription: string;
  onEdit: (row: DepositRow) => void;
  onDelete: (row: DepositRow) => void;
}

function statusLabel(row: DepositRow): string {
  return row.isMatured ? 'Matured' : 'Active';
}

function RowActions({
  row,
  abbreviation,
  onEdit,
  onDelete,
}: {
  row: DepositRow;
  abbreviation: string;
  onEdit: (row: DepositRow) => void;
  onDelete: (row: DepositRow) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Edit ${abbreviation} ${row.name}`}
        onClick={() => onEdit(row)}
        className="hover:bg-accent"
      >
        <Edit3 className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Delete ${abbreviation} ${row.name}`}
        onClick={() => onDelete(row)}
        className="hover:bg-accent"
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

function ProgressBar({ percent }: { percent: number }) {
  return (
    <div className="flex items-center space-x-2">
      <div className="w-20 bg-gray-200 rounded-full h-2">
        <div
          className="bg-blue-500 h-2 rounded-full transition-all duration-300"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-xs text-muted-foreground">{Math.round(percent)}%</span>
    </div>
  );
}

export function DepositDetailsTable({
  rows,
  singular,
  abbreviation,
  rateSuffix,
  tableDescription,
  onEdit,
  onDelete,
}: DepositDetailsTableProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{singular} Details</CardTitle>
        <p className="text-sm text-muted-foreground">{tableDescription}</p>
      </CardHeader>
      <CardContent>
        <div className="md:hidden space-y-3">
          {rows.map((row) => (
            <MobileDataCard
              key={row.id}
              title={row.name}
              headline={formatWholeRupees(row.currentValue)}
              subline={
                <span className={row.isMatured ? 'text-green-600' : 'text-muted-foreground'}>
                  {row.isMatured ? 'Matured' : `${Math.round(row.progressPercentage)}% done`}
                </span>
              }
              actions={
                <RowActions
                  row={row}
                  abbreviation={abbreviation}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              }
            >
              <MobileDataMetric label="Platform">{row.platform || '-'}</MobileDataMetric>
              <MobileDataMetric label="Invested">
                {formatRupees(row.amountInvested)}
              </MobileDataMetric>
              <MobileDataMetric label="Rate">{row.rateOfInterest}%</MobileDataMetric>
              <MobileDataMetric label="Maturity">
                {formatWholeRupees(row.maturityAmount)}
              </MobileDataMetric>
              <MobileDataMetric label="Interest">
                {formatWholeRupees(row.currentInterest)}
              </MobileDataMetric>
              <MobileDataMetric label="Status">{statusLabel(row)}</MobileDataMetric>
            </MobileDataCard>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{abbreviation} Name</TableHead>
                <TableHead>Platform</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Rate (%)</TableHead>
                <TableHead>Current Value</TableHead>
                <TableHead>Maturity Amount</TableHead>
                <TableHead>Interest Earned</TableHead>
                <TableHead>Progress</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.name}</TableCell>
                  <TableCell>{row.platform || '-'}</TableCell>
                  <TableCell>{formatRupees(row.amountInvested)}</TableCell>
                  <TableCell>
                    {row.rateOfInterest}%{rateSuffix}
                  </TableCell>
                  <TableCell className="text-green-600 font-medium">
                    {formatWholeRupees(row.currentValue)}
                  </TableCell>
                  <TableCell className="text-blue-600 font-medium">
                    {formatWholeRupees(row.maturityAmount)}
                  </TableCell>
                  <TableCell className="text-purple-600 font-medium">
                    {formatWholeRupees(row.currentInterest)}
                  </TableCell>
                  <TableCell>
                    <ProgressBar percent={row.progressPercentage} />
                  </TableCell>
                  <TableCell>
                    <span
                      className={`px-2 py-1 rounded-full text-xs font-medium ${
                        row.isMatured
                          ? 'bg-green-100 text-green-800'
                          : 'bg-yellow-100 text-yellow-800'
                      }`}
                    >
                      {statusLabel(row)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <RowActions
                      row={row}
                      abbreviation={abbreviation}
                      onEdit={onEdit}
                      onDelete={onDelete}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
