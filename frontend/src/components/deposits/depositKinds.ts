import { addMonths, differenceInDays, min as earliestOf } from 'date-fns';
import { zodResolver } from '@hookform/resolvers/zod';
import type { DefaultValues, FieldValues, Path, Resolver } from 'react-hook-form';
import {
  FixedDeposit,
  FixedDepositPayload,
  RecurringDeposit,
  RecurringDepositPayload,
} from '@myfinances/core/types';
import {
  fixedDepositEntrySchema,
  FixedDepositEntryValues,
  recurringDepositEntrySchema,
  RecurringDepositEntryValues,
} from '@myfinances/core/schemas/transactions';
import {
  fixedDepositMaturityAmount,
  fixedDepositProgress,
  recurringDepositMaturityAmount,
  recurringDepositProgress,
} from '@myfinances/core/calc/deposits';

export type ChartPoint = [timestamp: number, value: number];

export interface DepositRow {
  id: string;
  name: string;
  platform?: string;
  amountInvested: number;
  rateOfInterest: number;
  dateOfCreation: Date;
  dateOfMaturity: Date;
  currentInterest: number;
  currentValue: number;
  maturityAmount: number;
  progressPercentage: number;
  isMatured: boolean;
  timeline: ChartPoint[];
}

export type DepositFieldInput = 'text' | 'amount' | 'rate' | 'date';

export interface DepositFieldDef<TValues extends FieldValues> {
  name: Path<TValues>;
  label: string;
  input: DepositFieldInput;
  placeholder?: string;
}

export interface DepositKind<TDeposit, TValues extends FieldValues, TPayload> {
  abbreviation: string;
  singular: string;
  plural: string;
  rateSuffix: string;
  averageRateClassName: string;
  growthSubtitle: string;
  timelineDescription: string;
  tableDescription: string;
  resolver: Resolver<TValues, unknown, TValues>;
  fields: DepositFieldDef<TValues>[];
  emptyFormValues: DefaultValues<TValues>;
  toFormValues: (deposit: TDeposit) => DefaultValues<TValues>;
  toPayload: (values: TValues) => TPayload;
  toRow: (deposit: TDeposit, now: Date) => DepositRow;
}

interface DepositBasics {
  id: string;
  name: string;
  platform?: string;
  amountInvested: number;
  rateOfInterest: number;
  dateOfCreation: Date | string;
  dateOfMaturity: Date | string;
}

interface DepositValuation {
  valueAt: (date: Date) => { currentInterest: number; currentValue: number };
  maturityAmount: number;
  timelineDates: (created: Date, valuedUntil: Date, now: Date, maturity: Date) => Date[];
}

const FULL_PROGRESS_PERCENT = 100;
const MONTHS_PER_QUARTER = 3;

function elapsedPercent(start: Date, end: Date, now: Date): number {
  const totalDays = differenceInDays(end, start);
  if (totalDays <= 0) return FULL_PROGRESS_PERCENT;
  const elapsedDays = Math.min(differenceInDays(now, start), totalDays);
  return Math.max(
    0,
    Math.min((elapsedDays / totalDays) * FULL_PROGRESS_PERCENT, FULL_PROGRESS_PERCENT)
  );
}

function buildDepositRow(
  basics: DepositBasics,
  valuation: DepositValuation,
  now: Date
): DepositRow {
  const created = new Date(basics.dateOfCreation);
  const maturity = new Date(basics.dateOfMaturity);
  const valuedUntil = earliestOf([now, maturity]);
  const timeline: ChartPoint[] = valuation
    .timelineDates(created, valuedUntil, now, maturity)
    .map((date) => [date.getTime(), valuation.valueAt(date).currentValue]);
  timeline.push([maturity.getTime(), valuation.maturityAmount]);
  const currentValuation = valuation.valueAt(now);

  return {
    ...basics,
    dateOfCreation: created,
    dateOfMaturity: maturity,
    currentInterest: currentValuation.currentInterest,
    currentValue: currentValuation.currentValue,
    maturityAmount: valuation.maturityAmount,
    progressPercentage: elapsedPercent(created, maturity, now),
    isMatured: now >= maturity,
    timeline,
  };
}

function startAndValuedUntil(created: Date, valuedUntil: Date): Date[] {
  return [created, valuedUntil];
}

function startQuartersAndNow(created: Date, valuedUntil: Date, now: Date, maturity: Date): Date[] {
  const dates = [created];
  let quarterEnd = addMonths(created, MONTHS_PER_QUARTER);
  while (quarterEnd <= valuedUntil) {
    dates.push(quarterEnd);
    quarterEnd = addMonths(created, dates.length * MONTHS_PER_QUARTER);
  }
  if (now < maturity) dates.push(now);
  return dates;
}

const sharedTrailingFields = <TValues extends FieldValues>(): DepositFieldDef<TValues>[] => [
  {
    name: 'platform' as Path<TValues>,
    label: 'Platform (Optional)',
    input: 'text',
    placeholder: 'e.g. SBI, HDFC Bank',
  },
  { name: 'dateOfCreation' as Path<TValues>, label: 'Creation Date (DD-MM-YYYY)', input: 'date' },
  { name: 'dateOfMaturity' as Path<TValues>, label: 'Maturity Date (DD-MM-YYYY)', input: 'date' },
];

export const FIXED_DEPOSIT_KIND: DepositKind<
  FixedDeposit,
  FixedDepositEntryValues,
  FixedDepositPayload
> = {
  abbreviation: 'FD',
  singular: 'Fixed Deposit',
  plural: 'Fixed Deposits',
  rateSuffix: '',
  averageRateClassName: 'text-green-600',
  growthSubtitle: 'Investment growth from creation to maturity',
  timelineDescription: 'Growth timeline from creation to maturity for all FDs',
  tableDescription: 'Complete overview of all your fixed deposits',
  resolver: zodResolver(fixedDepositEntrySchema),
  fields: [
    {
      name: 'fixedDepositName',
      label: 'FD Name',
      input: 'text',
      placeholder: 'e.g. SBI FD 2024',
    },
    {
      name: 'amountInvested',
      label: 'Amount Invested',
      input: 'amount',
      placeholder: '100000',
    },
    { name: 'rateOfInterest', label: 'Rate of Interest (%)', input: 'rate', placeholder: '7.5' },
    ...sharedTrailingFields<FixedDepositEntryValues>(),
  ],
  emptyFormValues: {
    fixedDepositName: '',
    amountInvested: 0,
    rateOfInterest: 0,
    platform: '',
  },
  toFormValues: (fd) => ({
    fixedDepositName: fd.fixedDepositName,
    amountInvested: fd.amountInvested,
    rateOfInterest: fd.rateOfInterest,
    platform: fd.platform ?? '',
    dateOfCreation: new Date(fd.dateOfCreation),
    dateOfMaturity: new Date(fd.dateOfMaturity),
  }),
  toPayload: (values) => ({
    ...values,
    dateOfCreation: values.dateOfCreation.toISOString(),
    dateOfMaturity: values.dateOfMaturity.toISOString(),
  }),
  toRow: (fd, now) =>
    buildDepositRow(
      {
        id: fd._id,
        name: fd.fixedDepositName,
        platform: fd.platform,
        amountInvested: fd.amountInvested,
        rateOfInterest: fd.rateOfInterest,
        dateOfCreation: fd.dateOfCreation,
        dateOfMaturity: fd.dateOfMaturity,
      },
      {
        valueAt: (date) => fixedDepositProgress(fd, date),
        maturityAmount: fixedDepositMaturityAmount(fd),
        timelineDates: startAndValuedUntil,
      },
      now
    ),
};

export const RECURRING_DEPOSIT_KIND: DepositKind<
  RecurringDeposit,
  RecurringDepositEntryValues,
  RecurringDepositPayload
> = {
  abbreviation: 'RD',
  singular: 'Recurring Deposit',
  plural: 'Recurring Deposits',
  rateSuffix: ' (Compound)',
  averageRateClassName: 'text-orange-600',
  growthSubtitle: 'Investment growth with quarterly compound interest',
  timelineDescription: 'Growth timeline with quarterly compound interest for all RDs',
  tableDescription: 'Complete overview of all your recurring deposits with compound interest',
  resolver: zodResolver(recurringDepositEntrySchema),
  fields: [
    {
      name: 'recurringDepositName',
      label: 'RD Name',
      input: 'text',
      placeholder: 'e.g. SBI RD 2024',
    },
    {
      name: 'amountInvested',
      label: 'Total Deposited So Far',
      input: 'amount',
      placeholder: '100000',
    },
    {
      name: 'monthlyDeposit',
      label: 'Monthly Deposit Amount',
      input: 'amount',
      placeholder: '5000',
    },
    {
      name: 'rateOfInterest',
      label: 'Rate of Interest (% per annum)',
      input: 'rate',
      placeholder: '7.5',
    },
    ...sharedTrailingFields<RecurringDepositEntryValues>(),
  ],
  emptyFormValues: {
    recurringDepositName: '',
    amountInvested: 0,
    monthlyDeposit: 0,
    rateOfInterest: 0,
    platform: '',
  },
  toFormValues: (rd) => ({
    recurringDepositName: rd.recurringDepositName,
    amountInvested: rd.amountInvested,
    monthlyDeposit: rd.monthlyDeposit,
    rateOfInterest: rd.rateOfInterest,
    platform: rd.platform ?? '',
    dateOfCreation: new Date(rd.dateOfCreation),
    dateOfMaturity: new Date(rd.dateOfMaturity),
  }),
  toPayload: (values) => ({
    ...values,
    dateOfCreation: values.dateOfCreation.toISOString(),
    dateOfMaturity: values.dateOfMaturity.toISOString(),
  }),
  toRow: (rd, now) =>
    buildDepositRow(
      {
        id: rd._id,
        name: rd.recurringDepositName,
        platform: rd.platform,
        amountInvested: recurringDepositProgress(rd, now).invested,
        rateOfInterest: rd.rateOfInterest,
        dateOfCreation: rd.dateOfCreation,
        dateOfMaturity: rd.dateOfMaturity,
      },
      {
        valueAt: (date) => recurringDepositProgress(rd, date),
        maturityAmount: recurringDepositMaturityAmount(rd),
        timelineDates: startQuartersAndNow,
      },
      now
    ),
};
