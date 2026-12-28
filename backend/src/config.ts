import dotenv from 'dotenv';
import {
  DEFAULT_BROKERAGE_FLAT_INR,
  DEFAULT_BROKERAGE_PERCENT,
  DEFAULT_DP_CHARGE_INR,
  DEFAULT_PAPER_POSITION_INR,
} from './services/stockIdeas/tradingCosts';

function numberFromEnv(name: string, fallback: number, { allowZero }: { allowZero: boolean }) {
  const parsed = parseFloat(process.env[name] ?? '');
  const isValid = Number.isFinite(parsed) && (allowZero ? parsed >= 0 : parsed > 0);
  return isValid ? parsed : fallback;
}

dotenv.config();

interface Config {
  // Server configuration
  PORT: number;
  NODE_ENV: string;

  // Database configuration
  MONGO: string;

  //Coindcx API configuration
  COINDCX_API_KEY?: string;
  COINDCX_SECRET_KEY?: string;

  // Upstox API configuration (for future use)
  UPSTOX_CLIENT_ID?: string;
  UPSTOX_CLIENT_SECRET?: string;
  UPSTOX_REDIRECT_URI?: string;

  TWELVE_DATA_API_KEY?: string;

  // JWT secret
  JWT_SECRET: string;

  // MCP server URL (for ChatGPT proxy — defaults to prod)
  MCP_URL?: string;

  // Google OAuth2 for Gmail integration
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;

  // AES-256-GCM encryption key (64-char hex = 32 bytes)
  ENCRYPTION_KEY?: string;

  // PDF parsing microservice (Rust). When set, PDF parsing is offloaded to this service.
  // When unset, the Node.js inline parsers are used as fallback.
  PDF_PARSING_SERVICE_URL?: string;

  // Resend API key for sending password reset emails
  RESEND_API_KEY?: string;

  // Resend webhook secret for verifying email.received webhooks
  RESEND_WEBHOOK_SECRET?: string;

  // Frontend URL for password reset links (defaults to prod)
  FRONTEND_URL?: string;

  // VAPID keys for Web Push — generate with: npx web-push generate-vapid-keys
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;

  ANTHROPIC_API_KEY?: string;
  IDEAS_MAX_STOCKS: number;
  IDEAS_SCHEDULER_ENABLED: boolean;
  IDEAS_PRICE_INPUT_PER_MTOK_USD: number;
  IDEAS_PRICE_OUTPUT_PER_MTOK_USD: number;
  USD_INR: number;
  IDEAS_PAPER_POSITION_INR: number;
  TRADE_DP_CHARGE_INR: number;
  TRADE_BROKERAGE_FLAT_INR: number;
  TRADE_BROKERAGE_PERCENT: number;
  API_PUBLIC_URL: string;

  ENABLE_SWAGGER_UI: boolean;
}

// Validate required environment variables
const requiredEnvVars = ['MONGO', 'JWT_SECRET'];

for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}

// Export configuration object
const config: Config = {
  PORT: parseInt(process.env.PORT || '5000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',
  MONGO: process.env.MONGO!,
  UPSTOX_CLIENT_ID: process.env.UPSTOX_CLIENT_ID,
  UPSTOX_CLIENT_SECRET: process.env.UPSTOX_CLIENT_SECRET,
  UPSTOX_REDIRECT_URI: process.env.UPSTOX_REDIRECT_URI,
  COINDCX_API_KEY: process.env.COINDCX_API_KEY,
  COINDCX_SECRET_KEY: process.env.COINDCX_SECRET_KEY,
  TWELVE_DATA_API_KEY: process.env.TWELVE_DATA_API_KEY,
  JWT_SECRET: process.env.JWT_SECRET!,
  MCP_URL: process.env.MCP_URL,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI,
  ENCRYPTION_KEY: process.env.ENCRYPTION_KEY,
  PDF_PARSING_SERVICE_URL: process.env.PDF_PARSING_SERVICE_URL,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESEND_WEBHOOK_SECRET: process.env.RESEND_WEBHOOK_SECRET,
  FRONTEND_URL: process.env.FRONTEND_URL || 'https://www.my-finances.site',
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT || 'mailto:support@my-finances.site',
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  IDEAS_MAX_STOCKS: parseInt(process.env.IDEAS_MAX_STOCKS || '40', 10),
  IDEAS_SCHEDULER_ENABLED: process.env.IDEAS_SCHEDULER === 'on',
  IDEAS_PRICE_INPUT_PER_MTOK_USD: parseFloat(process.env.IDEAS_PRICE_INPUT_PER_MTOK_USD || '0.10'),
  IDEAS_PRICE_OUTPUT_PER_MTOK_USD: parseFloat(
    process.env.IDEAS_PRICE_OUTPUT_PER_MTOK_USD || '0.50'
  ),
  USD_INR: parseFloat(process.env.USD_INR || '85'),
  IDEAS_PAPER_POSITION_INR: numberFromEnv('IDEAS_PAPER_POSITION_INR', DEFAULT_PAPER_POSITION_INR, {
    allowZero: false,
  }),
  TRADE_DP_CHARGE_INR: numberFromEnv('TRADE_DP_CHARGE_INR', DEFAULT_DP_CHARGE_INR, {
    allowZero: true,
  }),
  TRADE_BROKERAGE_FLAT_INR: numberFromEnv('TRADE_BROKERAGE_FLAT_INR', DEFAULT_BROKERAGE_FLAT_INR, {
    allowZero: true,
  }),
  TRADE_BROKERAGE_PERCENT: numberFromEnv('TRADE_BROKERAGE_PERCENT', DEFAULT_BROKERAGE_PERCENT, {
    allowZero: true,
  }),
  API_PUBLIC_URL: process.env.API_PUBLIC_URL || 'https://api.my-finances.site',
  ENABLE_SWAGGER_UI: process.env.ENABLE_SWAGGER_UI === 'true',
};

export default config;
