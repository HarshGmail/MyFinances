const PERCENT = 100;

export const STT_DELIVERY_PERCENT = 0.1;
export const STAMP_DUTY_BUY_PERCENT = 0.015;
export const NSE_TRANSACTION_CHARGE_PERCENT = 0.00307;
export const SEBI_FEE_PERCENT = 0.0001;
export const GST_PERCENT = 18;
export const STCG_PERCENT = 20;
export const LTCG_PERCENT = 12.5;
export const HEALTH_AND_EDUCATION_CESS_PERCENT = 4;
export const LONG_TERM_HOLDING_MONTHS = 12;
export const BENCHMARK_DESCRIPTION = 'NIFTY 50 price index, excludes dividends';

export const DEFAULT_DP_CHARGE_INR = 20;
export const DEFAULT_BROKERAGE_FLAT_INR = 20;
export const DEFAULT_BROKERAGE_PERCENT = 0.1;
export const DEFAULT_PAPER_POSITION_INR = 100000;

export type HoldingPeriod = 'STCG' | 'LTCG';
export type TradeSide = 'buy' | 'sell';
export type PaperAction = 'BUY' | 'ADD' | 'HOLD' | 'TRIM' | 'SELL';

export interface TradingCostSettings {
  dpChargeInr: number;
  brokerageFlatInr: number;
  brokeragePercent: number;
  paperPositionInr: number;
}

export const DEFAULT_TRADING_COST_SETTINGS: TradingCostSettings = {
  dpChargeInr: DEFAULT_DP_CHARGE_INR,
  brokerageFlatInr: DEFAULT_BROKERAGE_FLAT_INR,
  brokeragePercent: DEFAULT_BROKERAGE_PERCENT,
  paperPositionInr: DEFAULT_PAPER_POSITION_INR,
};

export interface ChargeBreakdown {
  brokerage: number;
  stt: number;
  stampDuty: number;
  exchangeCharge: number;
  sebiFee: number;
  gst: number;
  dpCharge: number;
  total: number;
}

export interface TaxableGain {
  gain: number;
  holding: HoldingPeriod;
}

export interface CostAssumptions {
  sttDeliveryPercent: number;
  stampDutyBuyPercent: number;
  exchangeChargePercent: number;
  sebiFeePercent: number;
  gstPercentOnBrokerageAndExchangeFees: number;
  dpChargeInrPerSell: number;
  brokerageFlatInrPerOrder: number;
  brokeragePercentPerOrder: number;
  stcgPercent: number;
  ltcgPercent: number;
  cessPercentOnTax: number;
  longTermAfterMonths: number;
  ltcgExemptionApplied: false;
  paperPositionInr: number;
  benchmark: string;
}

export interface PaperTradeInput {
  action: PaperAction;
  priceAtIssue: number;
  exitPrice: number | null;
  issuedOn: string;
  exitOn: string;
}

const NO_CHARGES: ChargeBreakdown = {
  brokerage: 0,
  stt: 0,
  stampDuty: 0,
  exchangeCharge: 0,
  sebiFee: 0,
  gst: 0,
  dpCharge: 0,
  total: 0,
};

function fraction(percent: number): number {
  return percent / PERCENT;
}

function brokerageForOrder(orderValue: number, settings: TradingCostSettings): number {
  return Math.min(settings.brokerageFlatInr, orderValue * fraction(settings.brokeragePercent));
}

function isBuyAction(action: PaperAction): boolean {
  return action === 'BUY' || action === 'ADD';
}

export function chargesForSide(
  side: TradeSide,
  orderValue: number,
  settings: TradingCostSettings
): ChargeBreakdown {
  if (orderValue <= 0) return NO_CHARGES;
  const brokerage = brokerageForOrder(orderValue, settings);
  const exchangeCharge = orderValue * fraction(NSE_TRANSACTION_CHARGE_PERCENT);
  const sebiFee = orderValue * fraction(SEBI_FEE_PERCENT);
  const stt = orderValue * fraction(STT_DELIVERY_PERCENT);
  const stampDuty = side === 'buy' ? orderValue * fraction(STAMP_DUTY_BUY_PERCENT) : 0;
  const gst = (brokerage + exchangeCharge + sebiFee) * fraction(GST_PERCENT);
  const dpCharge = side === 'sell' ? settings.dpChargeInr : 0;
  const total = brokerage + stt + stampDuty + exchangeCharge + sebiFee + gst + dpCharge;
  return { brokerage, stt, stampDuty, exchangeCharge, sebiFee, gst, dpCharge, total };
}

export function addCharges(first: ChargeBreakdown, second: ChargeBreakdown): ChargeBreakdown {
  return {
    brokerage: first.brokerage + second.brokerage,
    stt: first.stt + second.stt,
    stampDuty: first.stampDuty + second.stampDuty,
    exchangeCharge: first.exchangeCharge + second.exchangeCharge,
    sebiFee: first.sebiFee + second.sebiFee,
    gst: first.gst + second.gst,
    dpCharge: first.dpCharge + second.dpCharge,
    total: first.total + second.total,
  };
}

export function roundTripCharges(
  buyValue: number,
  sellValue: number,
  settings: TradingCostSettings
): ChargeBreakdown {
  return addCharges(
    chargesForSide('buy', buyValue, settings),
    chargesForSide('sell', sellValue, settings)
  );
}

function utcMidnight(isoDate: string): Date {
  return new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
}

export function classifyHolding(boughtOn: string, soldOn: string): HoldingPeriod {
  const longTermAfter = utcMidnight(boughtOn);
  longTermAfter.setUTCMonth(longTermAfter.getUTCMonth() + LONG_TERM_HOLDING_MONTHS);
  return utcMidnight(soldOn).getTime() > longTermAfter.getTime() ? 'LTCG' : 'STCG';
}

function taxPercentFor(holding: HoldingPeriod): number {
  return holding === 'LTCG' ? LTCG_PERCENT : STCG_PERCENT;
}

export function capitalGainsTax(gain: number, holding: HoldingPeriod): number {
  if (gain <= 0) return 0;
  const cessMultiplier = 1 + fraction(HEALTH_AND_EDUCATION_CESS_PERCENT);
  return gain * fraction(taxPercentFor(holding)) * cessMultiplier;
}

export function estimateTaxAcrossTrades(gains: TaxableGain[]): number {
  const holdings: HoldingPeriod[] = ['STCG', 'LTCG'];
  return holdings.reduce((totalTax, holding) => {
    const netGain = gains
      .filter((entry) => entry.holding === holding)
      .reduce((sum, entry) => sum + entry.gain, 0);
    return totalTax + capitalGainsTax(netGain, holding);
  }, 0);
}

export function paperNetReturnPercent(
  trade: PaperTradeInput,
  settings: TradingCostSettings
): number | null {
  if (trade.action === 'HOLD' || trade.exitPrice === null || trade.priceAtIssue <= 0) return null;
  const position = settings.paperPositionInr;
  if (isBuyAction(trade.action)) {
    const sellValue = position * (trade.exitPrice / trade.priceAtIssue);
    const gain = sellValue - position;
    const charges = roundTripCharges(position, sellValue, settings).total;
    const tax = capitalGainsTax(gain, classifyHolding(trade.issuedOn, trade.exitOn));
    return ((gain - charges - tax) / position) * PERCENT;
  }
  const grossPercent = ((trade.priceAtIssue - trade.exitPrice) / trade.priceAtIssue) * PERCENT;
  const sellChargesPercent =
    (chargesForSide('sell', position, settings).total / position) * PERCENT;
  return grossPercent - sellChargesPercent;
}

export function buildCostAssumptions(settings: TradingCostSettings): CostAssumptions {
  return {
    sttDeliveryPercent: STT_DELIVERY_PERCENT,
    stampDutyBuyPercent: STAMP_DUTY_BUY_PERCENT,
    exchangeChargePercent: NSE_TRANSACTION_CHARGE_PERCENT,
    sebiFeePercent: SEBI_FEE_PERCENT,
    gstPercentOnBrokerageAndExchangeFees: GST_PERCENT,
    dpChargeInrPerSell: settings.dpChargeInr,
    brokerageFlatInrPerOrder: settings.brokerageFlatInr,
    brokeragePercentPerOrder: settings.brokeragePercent,
    stcgPercent: STCG_PERCENT,
    ltcgPercent: LTCG_PERCENT,
    cessPercentOnTax: HEALTH_AND_EDUCATION_CESS_PERCENT,
    longTermAfterMonths: LONG_TERM_HOLDING_MONTHS,
    ltcgExemptionApplied: false,
    paperPositionInr: settings.paperPositionInr,
    benchmark: BENCHMARK_DESCRIPTION,
  };
}
