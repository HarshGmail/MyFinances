import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { DepositRow } from './depositKinds';
import { formatDepositDate, formatRupees } from './depositFormat';

interface DepositAccountsDrawerProps {
  rows: DepositRow[];
  plural: string;
  abbreviation: string;
  rateSuffix: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddClick: () => void;
}

export function DepositAccountsDrawer({
  rows,
  plural,
  abbreviation,
  rateSuffix,
  open,
  onOpenChange,
  onAddClick,
}: DepositAccountsDrawerProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerTrigger asChild>
        <Button size="icon" variant="outline" aria-label={`Open ${plural.toLowerCase()}`}>
          <Plus className="h-4 w-4" />
        </Button>
      </DrawerTrigger>
      <DrawerContent className="h-full w-full sm:w-[35%] ml-auto">
        <DrawerHeader className="border-b">
          <div className="flex justify-between items-center">
            <DrawerTitle>{plural}</DrawerTitle>
            <Button
              size="icon"
              variant="outline"
              aria-label={`Add ${abbreviation}`}
              onClick={onAddClick}
            >
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </DrawerHeader>
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-muted-foreground">
              <p>No {plural} added yet</p>
              <p className="text-sm">Click the + button to add your first {abbreviation}</p>
            </div>
          ) : (
            rows.map((row) => (
              <Card key={row.id} className="hover:shadow-md transition">
                <CardContent className="p-4">
                  <div className="space-y-2">
                    <div className="font-medium text-base">{row.name}</div>
                    <div className="text-sm text-muted-foreground">
                      Amount: {formatRupees(row.amountInvested)}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Rate: {row.rateOfInterest}% per annum{rateSuffix}
                    </div>
                    {row.platform && (
                      <div className="text-sm text-muted-foreground">Platform: {row.platform}</div>
                    )}
                    <div className="text-sm text-muted-foreground">
                      Created: {formatDepositDate(row.dateOfCreation)}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Maturity: {formatDepositDate(row.dateOfMaturity)}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
