export type CapitalGainsAssetClass = 'stocks' | 'mutualFunds' | 'gold' | 'crypto';

export const EQUITY_LONG_TERM_AFTER_DAYS = 365;
export const GOLD_LONG_TERM_AFTER_DAYS = 730;
export const EQUITY_STCG_RATE = 0.2;
export const EQUITY_LTCG_RATE = 0.125;
export const GOLD_LTCG_RATE = 0.125;
export const CRYPTO_FLAT_RATE = 0.3;

const SLAB_RATE_NOT_ESTIMATED = 0;
const NOT_APPLICABLE = 0;

interface CapitalGainsTaxRule {
  longTermAfterDays: number | null;
  stcgRate: number;
  ltcgRate: number;
  flatRate: number;
}

const EQUITY_TAX_RULE: CapitalGainsTaxRule = {
  longTermAfterDays: EQUITY_LONG_TERM_AFTER_DAYS,
  stcgRate: EQUITY_STCG_RATE,
  ltcgRate: EQUITY_LTCG_RATE,
  flatRate: NOT_APPLICABLE,
};

export const CAPITAL_GAINS_TAX_RULES: Record<CapitalGainsAssetClass, CapitalGainsTaxRule> = {
  stocks: EQUITY_TAX_RULE,
  mutualFunds: EQUITY_TAX_RULE,
  gold: {
    longTermAfterDays: GOLD_LONG_TERM_AFTER_DAYS,
    stcgRate: SLAB_RATE_NOT_ESTIMATED,
    ltcgRate: GOLD_LTCG_RATE,
    flatRate: NOT_APPLICABLE,
  },
  crypto: {
    longTermAfterDays: null,
    stcgRate: NOT_APPLICABLE,
    ltcgRate: NOT_APPLICABLE,
    flatRate: CRYPTO_FLAT_RATE,
  },
};

export interface UnrealizedLot {
  key: string;
  units: number;
  costPerUnit: number;
  holdingDays: number;
}

export interface UnrealizedGainSplit {
  stcg: number;
  ltcg: number;
  flat30: number;
}

export interface UnrealizedGainTotals extends UnrealizedGainSplit {
  stcgTax: number;
  ltcgTax: number;
  flatTax: number;
}

export interface UnrealizedGains {
  totals: UnrealizedGainTotals;
  byKey: Record<string, UnrealizedGainSplit>;
}

function emptySplit(): UnrealizedGainSplit {
  return { stcg: 0, ltcg: 0, flat30: 0 };
}

function bucketFor(rule: CapitalGainsTaxRule, holdingDays: number): keyof UnrealizedGainSplit {
  if (rule.longTermAfterDays === null) return 'flat30';
  return holdingDays > rule.longTermAfterDays ? 'ltcg' : 'stcg';
}

function taxOn(gain: number, rate: number): number {
  return Math.max(0, gain) * rate;
}

export function computeUnrealizedGains(
  lots: UnrealizedLot[],
  currentPriceByKey: Map<string, number>,
  assetClass: CapitalGainsAssetClass
): UnrealizedGains {
  const rule = CAPITAL_GAINS_TAX_RULES[assetClass];
  const totals = emptySplit();
  const byKey: Record<string, UnrealizedGainSplit> = {};

  for (const lot of lots) {
    const currentPrice = currentPriceByKey.get(lot.key);
    const units = Number(lot.units);
    const costPerUnit = Number(lot.costPerUnit);
    if (currentPrice === undefined || !Number.isFinite(units) || !Number.isFinite(costPerUnit)) {
      continue;
    }
    const gain = (currentPrice - costPerUnit) * units;
    const bucket = bucketFor(rule, lot.holdingDays);
    totals[bucket] += gain;
    if (!byKey[lot.key]) byKey[lot.key] = emptySplit();
    byKey[lot.key][bucket] += gain;
  }

  return {
    totals: {
      ...totals,
      stcgTax: taxOn(totals.stcg, rule.stcgRate),
      ltcgTax: taxOn(totals.ltcg, rule.ltcgRate),
      flatTax: taxOn(totals.flat30, rule.flatRate),
    },
    byKey,
  };
}
