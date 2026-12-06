import { describe, expect, it } from 'vitest';
import { upiIngestSchema } from '../ingestController';
import { emailImportSchema } from '../../schemas/emailIntegration';
import { paymentHistoryInputSchema, salaryHistoryInputSchema } from '../../schemas/user';

describe('upiIngestSchema', () => {
  it('rejects a query operator in place of the token', () => {
    expect(
      upiIngestSchema.safeParse({ token: { $ne: null }, smsText: 'debited Rs 5' }).success
    ).toBe(false);
  });

  it('accepts a normal shortcut payload', () => {
    const parsed = upiIngestSchema.safeParse({
      token: 'a'.repeat(64),
      smsText: 'Rs.500 debited from a/c',
      reason: null,
    });
    expect(parsed.success).toBe(true);
  });
});

describe('emailImportSchema', () => {
  it('defaults missing asset lists to empty', () => {
    expect(emailImportSchema.parse({})).toEqual({
      mutualFunds: [],
      gold: [],
      stocks: [],
      crypto: [],
    });
  });

  it('rejects operator objects inside rows', () => {
    const result = emailImportSchema.safeParse({
      mutualFunds: [
        {
          date: '2026-01-02',
          fundName: { $gt: '' },
          numOfUnits: 1,
          fundPrice: 10,
          amount: 10,
          type: 'credit',
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('coerces dates and fills gold defaults', () => {
    const { gold } = emailImportSchema.parse({
      gold: [
        {
          date: '2026-01-02',
          goldPrice: 7000,
          quantity: 0.5,
          amount: 3500,
          type: 'credit',
          borrower: null,
        },
      ],
    });
    expect(gold[0].date).toBeInstanceOf(Date);
    expect(gold[0].tax).toBe(0);
    expect(gold[0].borrower).toBeUndefined();
  });
});

describe('salary and payment history', () => {
  it('coerces ISO dates and defaults bonus and arrears', () => {
    const [payment] = paymentHistoryInputSchema.parse([
      { month: '2026-10-01', baseAmount: 100, totalPaid: 120, bonus: null },
    ]);
    expect(payment.month).toBeInstanceOf(Date);
    expect(payment.bonus).toBe(0);
    expect(payment.arrears).toBe(0);
  });

  it('rejects non-numeric salaries and invalid dates', () => {
    expect(
      salaryHistoryInputSchema.safeParse([{ baseSalary: '1000', effectiveDate: '2026-04-01' }])
        .success
    ).toBe(false);
    expect(
      salaryHistoryInputSchema.safeParse([{ baseSalary: 1000, effectiveDate: 'not-a-date' }])
        .success
    ).toBe(false);
  });
});
