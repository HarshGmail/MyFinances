import { describe, expect, it } from 'vitest';
import {
  fixedDepositProgress,
  quarterlyCompoundInterest,
  recurringDepositInstallmentAmount,
  recurringDepositInstallments,
  recurringDepositMaturityAmount,
  recurringDepositProgress,
  simpleInterestAccrued,
  summariseFixedDeposits,
  summariseRecurringDeposits,
} from '../deposits';
import { FixedDeposit, RecurringDeposit } from '../../types';

const deposit = { _id: 'd1', userId: 'u1', platform: 'Bank' };

describe('deposit interest', () => {
  it('compounds quarterly and adds simple interest for leftover months', () => {
    const oneYear = quarterlyCompoundInterest(100000, 8, 12);
    expect(oneYear).toBeCloseTo(100000 * (1.02 ** 4 - 1), 6);
    const fourteenMonths = quarterlyCompoundInterest(100000, 8, 14);
    expect(fourteenMonths).toBeCloseTo(100000 * (1.02 ** 4 * (1 + (8 / 1200) * 2) - 1), 6);
  });

  it('accrues simple interest per day on a 365-day year', () => {
    expect(simpleInterestAccrued(36500, 10, 100)).toBeCloseTo(1000, 6);
  });

  it('caps FD accrual at maturity and sums invested vs value', () => {
    const fd: FixedDeposit = {
      ...deposit,
      fixedDepositName: 'FD',
      amountInvested: 36500,
      rateOfInterest: 10,
      dateOfCreation: new Date('2024-01-01'),
      dateOfMaturity: new Date('2025-01-01'),
    };
    const afterMaturity = summariseFixedDeposits([fd], new Date('2026-06-01'));
    expect(afterMaturity.invested).toBe(36500);
    expect(afterMaturity.currentValue).toBeCloseTo(36500 + 3660, 6);
    expect(afterMaturity.profitLossPercentage).toBeCloseTo((3660 / 36500) * 100, 6);
  });

  it('returns zeros for an empty RD list', () => {
    expect(summariseRecurringDeposits([])).toEqual({
      invested: 0,
      currentValue: 0,
      profitLoss: 0,
      profitLossPercentage: 0,
    });
  });

  it('values each RD installment from its own date instead of one lump sum', () => {
    const rd = recurringDeposit({ dateOfMaturity: new Date(2027, 0, 1) });
    const summary = summariseRecurringDeposits([rd], new Date(2026, 0, 1));
    expect(summary.invested).toBe(13000);
    expect(summary.currentValue).toBeCloseTo(installmentsValue(1000, 13, 0), 6);
  });

  it('matures a ₹1000 × 12 RD at 8% to about ₹12,529', () => {
    const rd = recurringDeposit({});
    const maturity = recurringDepositMaturityAmount(rd, new Date(2025, 5, 1));
    expect(maturity).toBeCloseTo(installmentsValue(1000, 12, 1), 6);
    expect(Math.round(maturity)).toBe(12529);
  });

  it('stops accruing RD interest after maturity', () => {
    const rd = recurringDeposit({});
    const atMaturity = recurringDepositProgress(rd, new Date(2026, 0, 1));
    const later = recurringDepositProgress(rd, new Date(2027, 6, 1));
    expect(later.invested).toBe(12000);
    expect(later.currentValue).toBeCloseTo(atMaturity.currentValue, 6);
    expect(later.currentValue).toBeCloseTo(recurringDepositMaturityAmount(rd), 6);
  });

  it('counts only installments paid so far as invested', () => {
    const rd = recurringDeposit({});
    const progress = recurringDepositProgress(rd, new Date(2025, 3, 15));
    expect(progress.installmentsPaid).toBe(4);
    expect(progress.invested).toBe(4000);
    expect(recurringDepositInstallments(rd, new Date(2025, 3, 15)).map((i) => i.date)).toEqual([
      new Date(2025, 0, 1),
      new Date(2025, 1, 1),
      new Date(2025, 2, 1),
      new Date(2025, 3, 1),
    ]);
  });

  it('has nothing invested in an RD that has not started', () => {
    const progress = recurringDepositProgress(recurringDeposit({}), new Date(2024, 11, 1));
    expect(progress.invested).toBe(0);
    expect(progress.currentValue).toBe(0);
  });

  it('spreads a legacy RD without a monthly deposit over the installments paid so far', () => {
    const rd = recurringDeposit({
      monthlyDeposit: undefined as unknown as number,
      amountInvested: 6000,
    });
    const asOf = new Date(2025, 5, 10);
    expect(recurringDepositInstallmentAmount(rd, asOf)).toBe(1000);
    const progress = recurringDepositProgress(rd, asOf);
    expect(progress.invested).toBeCloseTo(6000, 6);
    expect(progress.currentValue).toBeCloseTo(installmentsValue(1000, 6, 0), 6);
  });
});

describe('fixed deposit progress', () => {
  const fd: FixedDeposit = {
    ...deposit,
    fixedDepositName: 'FD',
    amountInvested: 36500,
    rateOfInterest: 10,
    dateOfCreation: new Date(2027, 0, 1),
    dateOfMaturity: new Date(2028, 0, 1),
  };

  it('accrues no interest before a future start date', () => {
    const progress = fixedDepositProgress(fd, new Date(2026, 11, 1));
    expect(progress.daysCompleted).toBe(0);
    expect(progress.currentInterest).toBe(0);
    expect(progress.currentValue).toBe(36500);
  });

  it('accrues simple interest part-way through', () => {
    const progress = fixedDepositProgress(fd, new Date(2027, 3, 11));
    expect(progress.daysCompleted).toBe(100);
    expect(progress.currentInterest).toBeCloseTo(1000, 6);
  });
});

function recurringDeposit(overrides: Partial<RecurringDeposit>): RecurringDeposit {
  return {
    ...deposit,
    recurringDepositName: 'RD',
    amountInvested: 12000,
    monthlyDeposit: 1000,
    rateOfInterest: 8,
    dateOfCreation: new Date(2025, 0, 1),
    dateOfMaturity: new Date(2026, 0, 1),
    ...overrides,
  };
}

function installmentsValue(amount: number, count: number, shortestMonthsHeld: number): number {
  let total = 0;
  for (let index = 0; index < count; index++) {
    total += amount * 1.02 ** ((shortestMonthsHeld + index) / 3);
  }
  return total;
}
