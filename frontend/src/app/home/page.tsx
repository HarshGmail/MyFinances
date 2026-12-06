'use client';

import { useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { SummaryStatCard } from '@/components/custom/SummaryStatCard';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Copy, CopyCheck, Info } from 'lucide-react';
import { formatCurrency, formatToPercentage } from '@myfinances/core/calc/numbers';
import { getProfitLossColor } from '@myfinances/core/calc/text';
import { useHomePortfolioData } from '@myfinances/core/hooks/useHomePortfolioData';
import { describePriceGaps, PriceAvailability } from '@myfinances/core/hooks/dataFeeds';
import { useAppStore } from '@/store/useAppStore';
import AssetPortfolioCard from './AssetPortfolioCard';
import DepositCard from './DepositCard';
import CapitalGainsCard from './CapitalGainsCard';
import GoalsCard from './GoalsCard';
import DashboardSkeleton from './DashboardSkeleton';
import HomeInfoSheet from './HomeInfoSheet';
import RefreshIndicator from './RefreshIndicator';

const Chart = dynamic(() => import('./Chart'), { ssr: false });

function PriceGapNotice({ availability }: { availability: PriceAvailability }) {
  if (!availability.hasGaps) return null;
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800 dark:border-yellow-800 dark:bg-yellow-900/20 dark:text-yellow-300"
    >
      <span className="flex items-center gap-1.5">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {describePriceGaps(availability)}
      </span>
      <Button variant="outline" size="sm" onClick={availability.retry}>
        Retry
      </Button>
    </div>
  );
}

export default function Home() {
  const [copied, setCopied] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const userDisplayName = useAppStore((state) => state.user?.name);
  const {
    userName,
    cgData,
    stockPortfolioData,
    mfPortfolioData,
    goldPortfolioData,
    cryptoPortfolioData,
    epfData,
    epfPortfolioData,
    fdData,
    rdData,
    portfolioSummary,
    stockXirr,
    mfXirr,
    goldXirr,
    cryptoXirr,
    overallXirr,
    stockCagr,
    mfCagr,
    goldCagr,
    cryptoCagr,
    overallCagr,
    polarCategories,
    investedData,
    currentValueData,
    isInitialLoad,
    isRefreshing,
    lastUpdatedAt,
    aiPrompt,
    priceAvailability,
  } = useHomePortfolioData(userDisplayName);

  const handleCopyPrompt = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(aiPrompt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = aiPrompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [aiPrompt]);

  if (isInitialLoad) return <DashboardSkeleton />;

  return (
    <div className="p-4">
      <div className="mb-6 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold">Portfolio Dashboard</h2>
          <div className="mt-1 md:hidden">
            <RefreshIndicator isRefreshing={isRefreshing} lastUpdatedAt={lastUpdatedAt} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="hidden md:block">
            <RefreshIndicator isRefreshing={isRefreshing} lastUpdatedAt={lastUpdatedAt} />
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="About this dashboard"
            title="About this dashboard"
            onClick={() => setInfoOpen(true)}
            className="rounded-full"
          >
            <Info className="h-5 w-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={copied ? 'Copied Portfolio Prompt' : 'Copy Portfolio Prompt'}
            title={copied ? 'Copied!' : 'Copy AI-ready portfolio prompt'}
            onClick={handleCopyPrompt}
            className="rounded-full"
          >
            {copied ? (
              <CopyCheck className="h-5 w-5 text-green-500" />
            ) : (
              <Copy className="h-5 w-5" />
            )}
          </Button>
        </div>
      </div>
      <HomeInfoSheet open={infoOpen} onOpenChange={setInfoOpen} />
      <PriceGapNotice availability={priceAvailability} />

      {/* Summary stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
        <SummaryStatCard
          label="Total Invested"
          value={formatCurrency(portfolioSummary.total.invested)}
        />
        <SummaryStatCard
          label={
            <>
              Total Current Value{' '}
              <span className={getProfitLossColor(portfolioSummary.total.profitLoss)}>
                ({formatCurrency(portfolioSummary.total.profitLoss)})
              </span>
            </>
          }
          value={
            <span className={getProfitLossColor(portfolioSummary.total.profitLoss)}>
              {formatCurrency(portfolioSummary.total.currentValue)}
            </span>
          }
          valueClassName={getProfitLossColor(portfolioSummary.total.profitLoss)}
        />
        <SummaryStatCard
          label="Total P&L %"
          value={`${formatToPercentage(portfolioSummary.total.profitLossPercentage)}%`}
          valueClassName={getProfitLossColor(portfolioSummary.total.profitLoss)}
        />
        <SummaryStatCard
          label="Overall XIRR %"
          value={overallXirr !== null ? `${overallXirr.toFixed(2)}%` : 'N/A'}
          valueClassName={
            overallXirr !== null && overallXirr >= 0 ? 'text-green-600' : 'text-red-600'
          }
        />
        <SummaryStatCard
          label="Overall CAGR %"
          value={overallCagr !== null ? `${overallCagr.toFixed(2)}%` : 'N/A'}
          valueClassName={
            overallCagr !== null && overallCagr >= 0 ? 'text-green-600' : 'text-red-600'
          }
        />
      </div>

      {/* Chart + Stocks/Gold/MF/Crypto cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <div className="flex items-stretch">
          <div className="bg-card rounded-lg p-4 w-full flex items-center justify-center h-full border shadow-sm">
            <Chart
              investedData={investedData}
              currentValueData={currentValueData}
              categories={polarCategories}
            />
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <AssetPortfolioCard
            title="Stocks Portfolio"
            summary={portfolioSummary.stocks}
            xirr={stockXirr}
            cagr={stockCagr}
            hasData={stockPortfolioData.length > 0}
            emptyMessage="No stock investments found"
          />
          <AssetPortfolioCard
            title="Gold Portfolio"
            summary={portfolioSummary.gold}
            xirr={goldXirr}
            cagr={goldCagr}
            hasData={goldPortfolioData.length > 0 && goldPortfolioData[0].totalInvested > 0}
            emptyMessage="No gold investments found"
          />
        </div>
        <div className="flex flex-col gap-6">
          <AssetPortfolioCard
            title="Mutual Funds Portfolio"
            summary={portfolioSummary.mutualFunds}
            xirr={mfXirr}
            cagr={mfCagr}
            hasData={mfPortfolioData.length > 0}
            emptyMessage="No mutual fund investments found"
          />
          <AssetPortfolioCard
            title="Crypto Portfolio"
            summary={portfolioSummary.crypto}
            xirr={cryptoXirr}
            cagr={cryptoCagr}
            hasData={cryptoPortfolioData.length > 0}
            emptyMessage="No crypto investments found"
          />
        </div>
      </div>

      {/* EPF / FD / RD cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        <Card className="p-6">
          <h3 className="text-lg font-semibold mb-1">EPF Portfolio</h3>
          {epfData && epfData.length > 0 ? (
            <div className="space-y-1">
              <div className="flex justify-between">
                <span>Total Balance:</span>
                <span className="text-blue-600 font-medium">
                  {formatCurrency(epfPortfolioData.currentValue)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Monthly Contribution:</span>
                <span>{formatCurrency(epfPortfolioData.monthlyContribution)}</span>
              </div>
              <div className="flex justify-between">
                <span>Annual Contribution:</span>
                <span>{formatCurrency(epfPortfolioData.annualContribution)}</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-24 text-muted-foreground">
              <p className="text-sm">No EPF accounts found</p>
            </div>
          )}
        </Card>
        <DepositCard
          title="Fixed Deposits Portfolio"
          summary={portfolioSummary.fd}
          items={fdData ?? []}
          emptyMessage="No fixed deposits found"
        />
        <DepositCard
          title="Recurring Deposits Portfolio"
          summary={portfolioSummary.rd}
          items={rdData ?? []}
          emptyMessage="No recurring deposits found"
        />
      </div>

      <GoalsCard />

      {/* Capital gains */}
      {cgData && <CapitalGainsCard cgData={cgData} />}

      {/* Footer */}
      <div className="text-center text-muted-foreground">
        <p>Welcome back, {userName}! Your comprehensive portfolio overview is ready.</p>
        <p className="text-sm mt-2">
          Total Assets: {stockPortfolioData.length} Stocks • {mfPortfolioData.length} Mutual Funds •{' '}
          {goldPortfolioData.filter((g) => g.totalInvested > 0).length} Gold •{' '}
          {cryptoPortfolioData.length} Crypto • {epfData?.length || 0} EPF • {fdData?.length || 0}{' '}
          FDs • {rdData?.length || 0} RDs
        </p>
      </div>
    </div>
  );
}
