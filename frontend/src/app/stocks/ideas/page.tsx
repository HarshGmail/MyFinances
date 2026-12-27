'use client';

import { useStockIdeasQuery } from '@myfinances/core/api/query/stockIdeas';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AccountabilityCard } from './AccountabilityCard';
import { IdeasList } from './IdeasList';
import { PriceTriggers } from './PriceTriggers';
import { RefreshPanel } from './RefreshPanel';
import { TrackRecord } from './TrackRecord';
import { WatchlistManager } from './WatchlistManager';
import {
  AI_OFF_BANNER_TEXT,
  DEFAULT_STOCK_IDEA_STYLE,
  DISCLAIMER_TEXT,
  STOCK_IDEA_STYLE_TABS,
} from './ideaConstants';

export default function StockIdeasPage() {
  const { data: overview } = useStockIdeasQuery();

  return (
    <div className="p-4 max-w-6xl mx-auto space-y-8">
      <header className="space-y-2">
        <h1 className="text-3xl font-bold">Stock ideas</h1>
        <p className="text-sm text-muted-foreground">{DISCLAIMER_TEXT}</p>
      </header>

      {overview && !overview.aiEnabled && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
        >
          {AI_OFF_BANNER_TEXT}
        </div>
      )}

      <RefreshPanel overview={overview} />

      <Tabs defaultValue={DEFAULT_STOCK_IDEA_STYLE} className="space-y-4">
        <TabsList>
          {STOCK_IDEA_STYLE_TABS.map((tab) => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {STOCK_IDEA_STYLE_TABS.map((tab) => (
          <TabsContent key={tab.value} value={tab.value}>
            <IdeasList style={tab.value} />
          </TabsContent>
        ))}
      </Tabs>

      <PriceTriggers />
      <WatchlistManager />
      <TrackRecord />
      <AccountabilityCard />
    </div>
  );
}
