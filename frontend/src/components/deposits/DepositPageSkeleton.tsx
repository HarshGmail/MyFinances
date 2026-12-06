import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const SUMMARY_LABEL_WIDTHS = ['w-32', 'w-36', 'w-28', 'w-24'];
const SUMMARY_VALUE_WIDTHS = ['w-24', 'w-28', 'w-32', 'w-20'];
const TABLE_COLUMN_COUNT = 9;
const TABLE_ROW_COUNT = 5;

export function DepositPageSkeleton() {
  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-8">
        <Skeleton className="h-9 w-32 mx-auto" />
        <Skeleton className="h-10 w-10" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        {SUMMARY_LABEL_WIDTHS.map((labelWidth, index) => (
          <Card key={labelWidth}>
            <CardHeader className="pb-2">
              <Skeleton className={`h-4 ${labelWidth}`} />
            </CardHeader>
            <CardContent>
              <Skeleton className={`h-8 ${SUMMARY_VALUE_WIDTHS[index]}`} />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mb-6">
        <CardHeader>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-80" />
        </CardHeader>
        <CardContent>
          <Skeleton className="w-full h-[500px]" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="grid grid-cols-9 gap-4 pb-2 border-b">
              {Array.from({ length: TABLE_COLUMN_COUNT }).map((_, i) => (
                <Skeleton key={i} className="h-4 w-20" />
              ))}
            </div>
            {Array.from({ length: TABLE_ROW_COUNT }).map((_, i) => (
              <div key={i} className="grid grid-cols-9 gap-4 py-2">
                {Array.from({ length: TABLE_COLUMN_COUNT }).map((_, j) => (
                  <Skeleton key={j} className="h-4 w-16" />
                ))}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
