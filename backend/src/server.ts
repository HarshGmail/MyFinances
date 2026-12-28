import config from './config';
import express from 'express';
import compression from 'compression';
import cors from 'cors';
import { CorsOptions } from 'cors';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import * as fs from 'fs';
import * as path from 'path';
import database from './database';
import { isIndexConflictError } from './utils/mongoErrors';
import {
  authRoutes,
  verifyRoutes,
  goldRouter,
  cryptoRouter,
  mutualFundsRouter,
  mutualFundsInfoRouter,
  stocksRouter,
  userGoalsRouter,
  epfRouter,
  fixedDepositsRouter,
  recurringDepositsRouter,
  inflationRouter,
  expenseRouter,
  expenseTransactionsRouter,
  assetTargetRouter,
  ingestRouter,
  chatgptRouter,
  capitalGainsRouter,
  emailIntegrationsRouter,
  webhooksRouter,
  vaultRouter,
  walletsRouter,
  pushRouter,
  creditCardsRouter,
} from './routes';
import { requestLogger, blockDemoMutations, errorHandler } from './middleware';
import { parseJsonBody, parseUrlEncodedBody } from './middleware/bodyParsers';
import { ensureSecurityIndexes } from './indexes';
import { startIdeaScheduler } from './services/stockIdeas/ideaScheduler';
import logger from './utils/logger';

const app = express();
const port = config.PORT;
const ORIGIN_APP_HEADER = 'x-origin-app';
const ORIGIN_APP_NAME = 'myfinances-backend';
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader(ORIGIN_APP_HEADER, ORIGIN_APP_NAME);
  next();
});
// CORS configuration

const corsOptions: CorsOptions = {
  origin: [
    'http://localhost:3000',
    'http://localhost:5000',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5000',
    /^https:\/\/my-finances(-[a-z0-9]+)*\.vercel\.app$/,
    'https://www.my-finances.site',
    'https://my-finances.site',
    'https://mcp.my-finances.site',
    'https://preview.my-finances.site',
  ],
  credentials: true,
  optionsSuccessStatus: 200,
};

// Middleware
app.use(cors(corsOptions));
app.use(compression());
app.use(parseJsonBody);
app.use(parseUrlEncodedBody);
app.use(cookieParser());
app.use(requestLogger);
app.use(blockDemoMutations); // Block mutations for demo users

const swaggerUiEnabled = config.NODE_ENV !== 'production' || config.ENABLE_SWAGGER_UI;

if (swaggerUiEnabled) {
  // Load swagger.json
  const swaggerDocument = JSON.parse(fs.readFileSync(path.join(__dirname, 'swagger.json'), 'utf8'));

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/targets', assetTargetRouter);
app.use('/api/gold', goldRouter);
app.use('/api/crypto', cryptoRouter);
app.use('/api/mutual-funds', mutualFundsRouter);
app.use('/api/funds', mutualFundsInfoRouter);
app.use('/api/stocks', stocksRouter);
app.use('/api/goals', userGoalsRouter);
app.use('/api/epf', epfRouter);
app.use('/api/fixed-deposit', fixedDepositsRouter);
app.use('/api/recurring-deposit', recurringDepositsRouter);
app.use('/api/inflation', inflationRouter);
app.use('/api/expenses', expenseRouter);
app.use('/api/expense-transactions', expenseTransactionsRouter);
app.use('/api/ingest', ingestRouter);
app.use('/api/webhooks', webhooksRouter);
app.use('/api/chatgpt', chatgptRouter);
app.use('/api/capital-gains', capitalGainsRouter);
app.use('/api/email-integration', emailIntegrationsRouter);
app.use('/api/vault', vaultRouter);
app.use('/api/wallets', walletsRouter);
app.use('/api/push', pushRouter);
app.use('/api/credit-cards', creditCardsRouter);
app.use('/api', verifyRoutes);

app.get('/api/health', (req, res) => {
  const databaseConnected = database.isConnected();
  res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? 'ok' : 'unavailable',
    database: databaseConnected ? 'connected' : 'disconnected',
  });
});

// Global error handler — must be the last middleware so it catches errors from all routes above
app.use(errorHandler);

const USER_SCOPED_COLLECTIONS = [
  'stocks',
  'digitalGold',
  'goldLeases',
  'goldAccountSummaries',
  'crypto',
  'mutualFunds',
  'mutualFundsInfo',
  'epfAccounts',
  'fixedDeposits',
  'recurringDeposits',
  'expenses',
  'expenseTransactions',
  'assetTargets',
  'userGoals',
  'creditCards',
  'creditCardStatements',
  'creditCardTransactions',
  'creditCardAlerts',
  'stockIdeas',
  'ideaRuns',
  'priceTriggers',
];

const UNIQUE_USER_INDEX_SPEC = { userId: 1 } as const;
const DEFAULT_USER_INDEX_NAME = 'userId_1';

async function ensureUniqueUserIndex(collectionName: string) {
  const collection = database.getDb().collection(collectionName);
  try {
    await collection.createIndex(UNIQUE_USER_INDEX_SPEC, { unique: true });
  } catch (error) {
    if (!isIndexConflictError(error)) throw error;
    logger.warn({ collectionName }, 'Replacing non-unique userId index with a unique one');
    await collection.dropIndex(DEFAULT_USER_INDEX_NAME);
    await collection.createIndex(UNIQUE_USER_INDEX_SPEC, { unique: true });
  }
}

const ENCRYPTION_KEY_PATTERN = /^[0-9a-f]{64}$/i;

function warnIfEncryptionKeyUnusable() {
  if (!ENCRYPTION_KEY_PATTERN.test(config.ENCRYPTION_KEY ?? '')) {
    logger.error(
      'ENCRYPTION_KEY is missing or not a 64-character hex string — the vault, PAN storage and email integration will fail at runtime'
    );
  }
}

// Initialize server
async function startServer() {
  try {
    warnIfEncryptionKeyUnusable();

    // Connect to MongoDB
    await database.connect();

    // Create TTL index for password reset tokens (auto-delete after expiry)
    await database
      .getDb()
      .collection('passwordResetTokens')
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });

    await database.getDb().collection('users').createIndex({ ingestToken: 1 }, { sparse: true });

    await database.getDb().collection('vaults').createIndex({ userId: 1 }, { unique: true });

    await database
      .getDb()
      .collection('walletMembers')
      .createIndex({ walletId: 1, userId: 1 }, { unique: true });

    await database.getDb().collection('walletMembers').createIndex({ userId: 1, status: 1 });

    await database.getDb().collection('walletInvites').createIndex({ token: 1 }, { unique: true });

    await Promise.all(
      USER_SCOPED_COLLECTIONS.map((name) =>
        database.getDb().collection(name).createIndex({ userId: 1 })
      )
    );

    await database
      .getDb()
      .collection('creditCardStatements')
      .createIndex({ userId: 1, cardId: 1, periodEnd: 1 }, { unique: true });

    await database
      .getDb()
      .collection('creditCardTransactions')
      .createIndex({ userId: 1, cardId: 1, date: -1 });

    await database
      .getDb()
      .collection('creditCardAlerts')
      .createIndex({ userId: 1, cardId: 1, gmailMessageId: 1 }, { unique: true });

    await ensureSecurityIndexes(database.getDb());

    await database.getDb().collection('goldRatesCache').createIndex({ date: 1 });

    await ensureUniqueUserIndex('stockWatchlists');

    await database
      .getDb()
      .collection('stockIdeas')
      .createIndex({ userId: 1, status: 1, symbol: 1, style: 1 });

    await database.getDb().collection('ideaRuns').createIndex({ userId: 1, startedAt: -1 });

    await database
      .getDb()
      .collection('priceTriggers')
      .createIndex({ userId: 1, status: 1, symbol: 1 });

    // Start the server
    app.listen(port, '0.0.0.0', () => {
      logger.info(`Server running at http://localhost:${port}`);
      if (swaggerUiEnabled) logger.info(`Swagger docs at http://localhost:${port}/api-docs`);
      startIdeaScheduler();
    });
  } catch (error) {
    logger.error({ err: error }, 'Failed to start server');
    process.exit(1);
  }
}

// Handle graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Shutting down server (SIGINT)');
  await database.disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  logger.info('Shutting down server (SIGTERM)');
  await database.disconnect();
  process.exit(0);
});

// Start the server
startServer();
