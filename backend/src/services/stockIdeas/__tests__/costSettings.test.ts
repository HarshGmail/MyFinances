import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadSettings() {
  vi.resetModules();
  const { tradingCostSettingsFromConfig } = await import('../costSettings.js');
  return tradingCostSettingsFromConfig();
}

describe('tradingCostSettingsFromConfig', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses the documented defaults when nothing is set', async () => {
    expect(await loadSettings()).toEqual({
      dpChargeInr: 20,
      brokerageFlatInr: 20,
      brokeragePercent: 0.1,
      paperPositionInr: 100000,
    });
  });

  it('reads valid numbers, including zero brokerage', async () => {
    vi.stubEnv('TRADE_BROKERAGE_FLAT_INR', '0');
    vi.stubEnv('TRADE_BROKERAGE_PERCENT', '0');
    vi.stubEnv('TRADE_DP_CHARGE_INR', '15.34');
    vi.stubEnv('IDEAS_PAPER_POSITION_INR', '50000');
    expect(await loadSettings()).toEqual({
      dpChargeInr: 15.34,
      brokerageFlatInr: 0,
      brokeragePercent: 0,
      paperPositionInr: 50000,
    });
  });

  it('falls back to defaults on invalid or non-positive input', async () => {
    vi.stubEnv('TRADE_BROKERAGE_FLAT_INR', 'abc');
    vi.stubEnv('TRADE_BROKERAGE_PERCENT', '-1');
    vi.stubEnv('TRADE_DP_CHARGE_INR', '');
    vi.stubEnv('IDEAS_PAPER_POSITION_INR', '0');
    expect(await loadSettings()).toEqual({
      dpChargeInr: 20,
      brokerageFlatInr: 20,
      brokeragePercent: 0.1,
      paperPositionInr: 100000,
    });
  });
});
