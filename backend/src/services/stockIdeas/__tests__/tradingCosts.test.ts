import { describe, expect, it } from 'vitest';
import {
  buildCostAssumptions,
  capitalGainsTax,
  chargesForSide,
  classifyHolding,
  DEFAULT_TRADING_COST_SETTINGS,
  estimateTaxAcrossTrades,
  paperNetReturnPercent,
  roundTripCharges,
  TradingCostSettings,
} from '../tradingCosts';

const DECIMAL_PLACES = 6;
const ZERO_BROKERAGE_SETTINGS: TradingCostSettings = {
  ...DEFAULT_TRADING_COST_SETTINGS,
  brokerageFlatInr: 0,
  brokeragePercent: 0,
};

describe('roundTripCharges', () => {
  it('matches the hand-worked total for buying Rs 1,00,000 and selling Rs 1,10,000', () => {
    const charges = roundTripCharges(100000, 110000, DEFAULT_TRADING_COST_SETTINGS);
    expect(charges.brokerage).toBeCloseTo(40, DECIMAL_PLACES);
    expect(charges.stt).toBeCloseTo(210, DECIMAL_PLACES);
    expect(charges.stampDuty).toBeCloseTo(15, DECIMAL_PLACES);
    expect(charges.exchangeCharge).toBeCloseTo(6.447, DECIMAL_PLACES);
    expect(charges.sebiFee).toBeCloseTo(0.21, DECIMAL_PLACES);
    expect(charges.gst).toBeCloseTo(8.39826, DECIMAL_PLACES);
    expect(charges.dpCharge).toBeCloseTo(20, DECIMAL_PLACES);
    expect(charges.total).toBeCloseTo(300.05526, DECIMAL_PLACES);
  });

  it('caps brokerage at the percent rate on small orders', () => {
    const charges = chargesForSide('buy', 5000, DEFAULT_TRADING_COST_SETTINGS);
    expect(charges.brokerage).toBeCloseTo(5, DECIMAL_PLACES);
  });

  it('charges no brokerage and no GST on STT for a zero-brokerage broker', () => {
    const charges = roundTripCharges(100000, 110000, ZERO_BROKERAGE_SETTINGS);
    expect(charges.brokerage).toBe(0);
    expect(charges.gst).toBeCloseTo(0.18 * (6.447 + 0.21), DECIMAL_PLACES);
  });

  it('applies stamp duty only on the buy side and the DP charge only on the sell side', () => {
    const buy = chargesForSide('buy', 100000, DEFAULT_TRADING_COST_SETTINGS);
    const sell = chargesForSide('sell', 100000, DEFAULT_TRADING_COST_SETTINGS);
    expect(buy.stampDuty).toBeCloseTo(15, DECIMAL_PLACES);
    expect(buy.dpCharge).toBe(0);
    expect(sell.stampDuty).toBe(0);
    expect(sell.dpCharge).toBe(20);
  });

  it('charges nothing on an empty order', () => {
    expect(chargesForSide('sell', 0, DEFAULT_TRADING_COST_SETTINGS).total).toBe(0);
  });
});

describe('classifyHolding', () => {
  it('treats exactly twelve months as short term', () => {
    expect(classifyHolding('2025-03-10', '2026-03-10')).toBe('STCG');
  });

  it('treats one day past twelve months as long term', () => {
    expect(classifyHolding('2025-03-10', '2026-03-11')).toBe('LTCG');
  });

  it('counts twelve calendar months across a leap day', () => {
    expect(classifyHolding('2023-03-01', '2024-03-01')).toBe('STCG');
    expect(classifyHolding('2023-03-01', '2024-03-02')).toBe('LTCG');
  });
});

describe('capitalGainsTax', () => {
  it('taxes a short term gain at 20 percent plus 4 percent cess', () => {
    expect(capitalGainsTax(10000, 'STCG')).toBeCloseTo(2080, DECIMAL_PLACES);
  });

  it('taxes a long term gain at 12.5 percent plus 4 percent cess', () => {
    expect(capitalGainsTax(10000, 'LTCG')).toBeCloseTo(1300, DECIMAL_PLACES);
  });

  it('charges no tax on a loss', () => {
    expect(capitalGainsTax(-5000, 'STCG')).toBe(0);
    expect(capitalGainsTax(0, 'LTCG')).toBe(0);
  });
});

describe('estimateTaxAcrossTrades', () => {
  it('nets gains and losses within each tax type before applying the rate', () => {
    const tax = estimateTaxAcrossTrades([
      { gain: 10000, holding: 'STCG' },
      { gain: -4000, holding: 'STCG' },
      { gain: 20000, holding: 'LTCG' },
      { gain: -5000, holding: 'LTCG' },
    ]);
    expect(tax).toBeCloseTo(6000 * 0.2 * 1.04 + 15000 * 0.125 * 1.04, DECIMAL_PLACES);
  });

  it('does not let a short term loss offset a long term gain', () => {
    const tax = estimateTaxAcrossTrades([
      { gain: -10000, holding: 'STCG' },
      { gain: 10000, holding: 'LTCG' },
    ]);
    expect(tax).toBeCloseTo(1300, DECIMAL_PLACES);
  });

  it('floors a net loss within a tax type at zero', () => {
    const tax = estimateTaxAcrossTrades([
      { gain: 3000, holding: 'STCG' },
      { gain: -9000, holding: 'STCG' },
    ]);
    expect(tax).toBe(0);
  });
});

describe('paperNetReturnPercent', () => {
  const buyIdea = {
    action: 'BUY' as const,
    priceAtIssue: 100,
    exitPrice: 110,
    issuedOn: '2026-11-01',
    exitOn: '2026-12-01',
  };

  it('subtracts round-trip charges and short term tax from a buy that gains 10 percent', () => {
    const net = paperNetReturnPercent(buyIdea, DEFAULT_TRADING_COST_SETTINGS);
    expect(net).toBeCloseTo((10000 - 300.05526 - 2080) / 1000, DECIMAL_PLACES);
    expect(net).toBeCloseTo(7.61994474, DECIMAL_PLACES);
  });

  it('uses the long term rate after twelve months', () => {
    const net = paperNetReturnPercent(
      { ...buyIdea, issuedOn: '2025-11-01', exitOn: '2026-12-01' },
      DEFAULT_TRADING_COST_SETTINGS
    );
    expect(net).toBeCloseTo((10000 - 300.05526 - 1300) / 1000, DECIMAL_PLACES);
  });

  it('adds charges but no tax to a losing buy', () => {
    const net = paperNetReturnPercent({ ...buyIdea, exitPrice: 90 }, DEFAULT_TRADING_COST_SETTINGS);
    const sellValue = 90000;
    const charges = roundTripCharges(100000, sellValue, DEFAULT_TRADING_COST_SETTINGS).total;
    expect(net).toBeCloseTo((-10000 - charges) / 1000, DECIMAL_PLACES);
  });

  it('deducts only sell-side charges from a sell idea and applies no tax', () => {
    const net = paperNetReturnPercent(
      { ...buyIdea, action: 'SELL', exitPrice: 90 },
      DEFAULT_TRADING_COST_SETTINGS
    );
    const sellCharges = chargesForSide('sell', 100000, DEFAULT_TRADING_COST_SETTINGS).total;
    expect(sellCharges).toBeCloseTo(147.3406, DECIMAL_PLACES);
    expect(net).toBeCloseTo(10 - sellCharges / 1000, DECIMAL_PLACES);
  });

  it('returns null for HOLD, for a missing exit price and for a bad issue price', () => {
    expect(
      paperNetReturnPercent({ ...buyIdea, action: 'HOLD' }, DEFAULT_TRADING_COST_SETTINGS)
    ).toBeNull();
    expect(
      paperNetReturnPercent({ ...buyIdea, exitPrice: null }, DEFAULT_TRADING_COST_SETTINGS)
    ).toBeNull();
    expect(
      paperNetReturnPercent({ ...buyIdea, priceAtIssue: 0 }, DEFAULT_TRADING_COST_SETTINGS)
    ).toBeNull();
  });
});

describe('buildCostAssumptions', () => {
  it('reports the rates and settings used, and that the LTCG exemption is not applied', () => {
    const assumptions = buildCostAssumptions(DEFAULT_TRADING_COST_SETTINGS);
    expect(assumptions).toMatchObject({
      sttDeliveryPercent: 0.1,
      stampDutyBuyPercent: 0.015,
      gstPercentOnBrokerageAndExchangeFees: 18,
      dpChargeInrPerSell: 20,
      brokerageFlatInrPerOrder: 20,
      brokeragePercentPerOrder: 0.1,
      stcgPercent: 20,
      ltcgPercent: 12.5,
      cessPercentOnTax: 4,
      ltcgExemptionApplied: false,
      paperPositionInr: 100000,
      benchmark: 'NIFTY 50 price index, excludes dividends',
    });
  });
});
