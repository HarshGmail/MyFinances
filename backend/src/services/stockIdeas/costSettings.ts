import config from '../../config';
import { TradingCostSettings } from './tradingCosts';

export function tradingCostSettingsFromConfig(): TradingCostSettings {
  return {
    dpChargeInr: config.TRADE_DP_CHARGE_INR,
    brokerageFlatInr: config.TRADE_BROKERAGE_FLAT_INR,
    brokeragePercent: config.TRADE_BROKERAGE_PERCENT,
    paperPositionInr: config.IDEAS_PAPER_POSITION_INR,
  };
}
