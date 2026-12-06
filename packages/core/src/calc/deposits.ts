import { addMonths, differenceInDays, differenceInMonths } from 'date-fns';
import { FixedDeposit, RecurringDeposit } from '../types';

const DAYS_PER_YEAR = 365;
const MONTHS_PER_QUARTER = 3;
const PERCENT_TO_QUARTERLY_RATE = 400;
const PERCENT_TO_MONTHLY_RATE = 1200;
const PERCENT = 100;
const MIN_RD_TENURE_MONTHS = 1;

export interface DepositSummary {
  invested: number;
  currentValue: number;
  profitLoss: number;
  profitLossPercentage: number;
}

export interface DepositInstallment {
  date: Date;
  amount: number;
}

export function quarterlyCompoundInterest(
  principal: number,
  ratePercent: number,
  timeInMonths: number
): number {
  const quarters = Math.floor(timeInMonths / MONTHS_PER_QUARTER);
  const remainingMonths = timeInMonths % MONTHS_PER_QUARTER;
  let amount = principal * Math.pow(1 + ratePercent / PERCENT_TO_QUARTERLY_RATE, quarters);
  if (remainingMonths > 0) {
    amount = amount * (1 + (ratePercent / PERCENT_TO_MONTHLY_RATE) * remainingMonths);
  }
  return amount - principal;
}

export function simpleInterestAccrued(
  principal: number,
  ratePercent: number,
  daysElapsed: number
): number {
  return (principal * (ratePercent / PERCENT) * daysElapsed) / DAYS_PER_YEAR;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function fixedDepositProgress(fd: FixedDeposit, now: Date = new Date()) {
  const created = new Date(fd.dateOfCreation);
  const totalDays = Math.max(0, differenceInDays(new Date(fd.dateOfMaturity), created));
  const daysCompleted = clamp(differenceInDays(now, created), 0, totalDays);
  const currentInterest = simpleInterestAccrued(
    fd.amountInvested,
    fd.rateOfInterest,
    daysCompleted
  );
  return {
    totalDays,
    daysCompleted,
    currentInterest,
    currentValue: fd.amountInvested + currentInterest,
  };
}

function recurringDepositTenureMonths(rd: RecurringDeposit): number {
  return Math.max(
    MIN_RD_TENURE_MONTHS,
    differenceInMonths(new Date(rd.dateOfMaturity), new Date(rd.dateOfCreation))
  );
}

function installmentsPaidBy(rd: RecurringDeposit, asOf: Date): number {
  const created = new Date(rd.dateOfCreation);
  if (asOf < created) return 0;
  return Math.min(differenceInMonths(asOf, created) + 1, recurringDepositTenureMonths(rd));
}

function hasMonthlyDeposit(rd: RecurringDeposit): boolean {
  return Number.isFinite(rd.monthlyDeposit) && rd.monthlyDeposit > 0;
}

export function recurringDepositInstallmentAmount(
  rd: RecurringDeposit,
  asOf: Date = new Date()
): number {
  if (hasMonthlyDeposit(rd)) return rd.monthlyDeposit;
  const paid = installmentsPaidBy(rd, asOf);
  return paid > 0 ? rd.amountInvested / paid : 0;
}

function buildInstallments(rd: RecurringDeposit, count: number, asOf: Date): DepositInstallment[] {
  const created = new Date(rd.dateOfCreation);
  const amount = recurringDepositInstallmentAmount(rd, asOf);
  return Array.from({ length: count }, (_, month) => ({
    date: addMonths(created, month),
    amount,
  }));
}

export function recurringDepositInstallments(
  rd: RecurringDeposit,
  asOf: Date = new Date()
): DepositInstallment[] {
  return buildInstallments(rd, installmentsPaidBy(rd, asOf), asOf);
}

function compoundedInstallmentValue(
  installment: DepositInstallment,
  ratePercent: number,
  valuationDate: Date
): number {
  const monthsHeld = Math.max(0, differenceInMonths(valuationDate, installment.date));
  const quartersHeld = monthsHeld / MONTHS_PER_QUARTER;
  return installment.amount * Math.pow(1 + ratePercent / PERCENT_TO_QUARTERLY_RATE, quartersHeld);
}

function valueInstallments(
  installments: DepositInstallment[],
  ratePercent: number,
  valuationDate: Date
): number {
  return installments.reduce(
    (sum, installment) => sum + compoundedInstallmentValue(installment, ratePercent, valuationDate),
    0
  );
}

function earlierOf(a: Date, b: Date): Date {
  return a.getTime() <= b.getTime() ? a : b;
}

export function recurringDepositProgress(rd: RecurringDeposit, now: Date = new Date()) {
  const created = new Date(rd.dateOfCreation);
  const maturity = new Date(rd.dateOfMaturity);
  const totalMonths = recurringDepositTenureMonths(rd);
  const monthsCompleted = clamp(differenceInMonths(now, created), 0, totalMonths);
  const installments = recurringDepositInstallments(rd, now);
  const invested = installments.reduce((sum, installment) => sum + installment.amount, 0);
  const currentValue = valueInstallments(installments, rd.rateOfInterest, earlierOf(now, maturity));
  return {
    totalMonths,
    monthsCompleted,
    installmentsPaid: installments.length,
    invested,
    currentInterest: currentValue - invested,
    currentValue,
  };
}

function summarise(rows: { invested: number; currentValue: number }[]): DepositSummary {
  const invested = rows.reduce((sum, row) => sum + row.invested, 0);
  const currentValue = rows.reduce((sum, row) => sum + row.currentValue, 0);
  const profitLoss = currentValue - invested;
  return {
    invested,
    currentValue,
    profitLoss,
    profitLossPercentage: invested > 0 ? (profitLoss / invested) * PERCENT : 0,
  };
}

export function summariseFixedDeposits(fds: FixedDeposit[], now?: Date): DepositSummary {
  return summarise(
    fds.map((fd) => ({
      invested: fd.amountInvested,
      currentValue: fixedDepositProgress(fd, now).currentValue,
    }))
  );
}

export function summariseRecurringDeposits(rds: RecurringDeposit[], now?: Date): DepositSummary {
  return summarise(rds.map((rd) => recurringDepositProgress(rd, now)));
}

export function fixedDepositMaturityAmount(fd: FixedDeposit): number {
  const { totalDays } = fixedDepositProgress(fd);
  return fd.amountInvested + simpleInterestAccrued(fd.amountInvested, fd.rateOfInterest, totalDays);
}

export function recurringDepositMaturityAmount(
  rd: RecurringDeposit,
  asOf: Date = new Date()
): number {
  const allInstallments = buildInstallments(rd, recurringDepositTenureMonths(rd), asOf);
  return valueInstallments(allInstallments, rd.rateOfInterest, new Date(rd.dateOfMaturity));
}
