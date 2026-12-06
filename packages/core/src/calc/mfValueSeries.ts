import {
  MutualFundInfo,
  MutualFundNavHistory,
  MutualFundNavHistoryItem,
  MutualFundTransaction,
} from '../types';
import { formatToTwoDecimals } from './numbers';

export type SeriesPoint = [timestamp: number, value: number];

export interface MfValueSeries {
  valuation: SeriesPoint[];
  invested: SeriesPoint[];
}

export interface MfValueSeriesResult {
  combined: MfValueSeries;
  byFund: Record<string, MfValueSeries>;
}

interface HoldingAfterDay {
  units: number;
  costBasis: number;
}

const UNIT_EPSILON = 1e-9;

function localDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dayKeyToTimestamp(dayKey: string): number {
  return new Date(`${dayKey}T00:00:00`).getTime();
}

function navDateToDayKey(ddmmyyyy: string): string {
  const [day, month, year] = ddmmyyyy.split('-');
  return `${year}-${month}-${day}`;
}

function byDateAscending(a: MutualFundTransaction, b: MutualFundTransaction): number {
  return new Date(a.date).getTime() - new Date(b.date).getTime();
}

function holdingAfterEachDay(sortedTxs: MutualFundTransaction[]): Map<string, HoldingAfterDay> {
  const byDay = new Map<string, HoldingAfterDay>();
  let units = 0;
  let costBasis = 0;
  for (const tx of sortedTxs) {
    if (tx.type === 'credit') {
      units += tx.numOfUnits;
      costBasis += tx.amount;
    } else {
      const unitsSold = Math.min(tx.numOfUnits, units);
      const averageCost = units > UNIT_EPSILON ? costBasis / units : 0;
      costBasis -= averageCost * unitsSold;
      units -= unitsSold;
    }
    if (units <= UNIT_EPSILON) {
      units = 0;
      costBasis = 0;
    }
    byDay.set(localDayKey(new Date(tx.date)), { units, costBasis });
  }
  return byDay;
}

function navByDay(navHistory: MutualFundNavHistoryItem | undefined): Map<string, number> {
  const navs = new Map<string, number>();
  navHistory?.data?.forEach((point) => {
    navs.set(navDateToDayKey(point.date), parseFloat(point.nav));
  });
  return navs;
}

function fundValueSeries(
  sortedTxs: MutualFundTransaction[],
  navs: Map<string, number>,
  today: Date
): MfValueSeries {
  const holdings = holdingAfterEachDay(sortedTxs);
  const valuation: SeriesPoint[] = [];
  const invested: SeriesPoint[] = [];
  let current: HoldingAfterDay = { units: 0, costBasis: 0 };
  let lastKnownNav: number | null = null;
  const lastDayKey = localDayKey(today);

  for (
    const day = new Date(sortedTxs[0].date);
    localDayKey(day) <= lastDayKey;
    day.setDate(day.getDate() + 1)
  ) {
    const dayKey = localDayKey(day);
    current = holdings.get(dayKey) ?? current;
    lastKnownNav = navs.get(dayKey) ?? lastKnownNav;
    if (lastKnownNav === null || current.units <= 0) continue;
    const timestamp = dayKeyToTimestamp(dayKey);
    valuation.push([timestamp, formatToTwoDecimals(current.units * lastKnownNav)]);
    invested.push([timestamp, formatToTwoDecimals(current.costBasis)]);
  }
  return { valuation, invested };
}

function costBasisChangesByTimestamp(sortedTxs: MutualFundTransaction[]): Map<number, number> {
  const changes = new Map<number, number>();
  let previousCostBasis = 0;
  holdingAfterEachDay(sortedTxs).forEach(({ costBasis }, dayKey) => {
    changes.set(dayKeyToTimestamp(dayKey), costBasis - previousCostBasis);
    previousCostBasis = costBasis;
  });
  return changes;
}

function combinedInvestedAt(
  timestamps: number[],
  txsByFund: Map<string, MutualFundTransaction[]>
): SeriesPoint[] {
  const totalChanges = new Map<number, number>();
  txsByFund.forEach((txs) => {
    costBasisChangesByTimestamp(txs).forEach((change, timestamp) => {
      totalChanges.set(timestamp, (totalChanges.get(timestamp) ?? 0) + change);
    });
  });
  const changeTimestamps = Array.from(totalChanges.keys()).sort((a, b) => a - b);
  let changeIndex = 0;
  let runningTotal = 0;
  return timestamps.map((timestamp) => {
    while (changeIndex < changeTimestamps.length && changeTimestamps[changeIndex] <= timestamp) {
      runningTotal += totalChanges.get(changeTimestamps[changeIndex])!;
      changeIndex++;
    }
    return [timestamp, formatToTwoDecimals(runningTotal)];
  });
}

function groupSortedByFund(
  transactions: MutualFundTransaction[]
): Map<string, MutualFundTransaction[]> {
  const grouped = new Map<string, MutualFundTransaction[]>();
  [...transactions].sort(byDateAscending).forEach((tx) => {
    const fundTxs = grouped.get(tx.fundName) ?? [];
    fundTxs.push(tx);
    grouped.set(tx.fundName, fundTxs);
  });
  return grouped;
}

export function buildMfValueSeries(
  transactions: MutualFundTransaction[],
  funds: MutualFundInfo[],
  navHistory: MutualFundNavHistory,
  today: Date = new Date()
): MfValueSeriesResult {
  const txsByFund = groupSortedByFund(transactions);
  const combinedValuation = new Map<number, number>();
  const byFund: Record<string, MfValueSeries> = {};

  funds.forEach(({ fundName, schemeNumber }) => {
    if (!fundName) return;
    const fundNavHistory = navHistory[schemeNumber];
    const fundTxs = txsByFund.get(fundName);
    if (!fundNavHistory?.data || !fundTxs?.length) return;

    const series = fundValueSeries(fundTxs, navByDay(fundNavHistory), today);
    byFund[fundName] = series;
    series.valuation.forEach(([timestamp, value]) => {
      combinedValuation.set(timestamp, (combinedValuation.get(timestamp) ?? 0) + value);
    });
  });

  const valuation: SeriesPoint[] = Array.from(combinedValuation.entries())
    .sort(([a], [b]) => a - b)
    .map(([timestamp, value]) => [timestamp, formatToTwoDecimals(value)]);
  const invested = combinedInvestedAt(
    valuation.map(([timestamp]) => timestamp),
    txsByFund
  );

  return { combined: { valuation, invested }, byFund };
}
