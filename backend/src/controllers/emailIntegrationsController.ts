import { Request, Response } from 'express';
import { ObjectId } from 'mongodb';
import axios from 'axios';
import database from '../database';
import { fundNameSimilarity, lookupMFAPIScheme } from '../utils/fundNameMatch';
import {
  extractRequestToken,
  getUserFromRequest,
  verifyActiveAuthToken,
} from '../utils/jwtHelpers';
import { createGmailOAuthState, readGmailOAuthStateUserId } from '../utils/oauthState';
import { GmailClient } from '../services/gmailService';
import {
  parseBailmentPdf,
  commitIdFromFilename,
  BailmentContext,
} from '../services/safegoldBailmentParser';
import { parseCdslMFTransactions, ParsedMFTransaction } from '../services/cdslParser';
import { ParsedStockHolding } from '../services/cdslStocksParser';
import {
  parseSafeGoldTransactions,
  parseSafeGoldAccountSummary,
  ParsedGoldTransaction,
  SafeGoldAccountSummary,
  LEASE_CATEGORIES,
  GoldCategory,
} from '../services/safegoldParser';
import { parseCoinDCXTradeEmail, ParsedCoinDCXTrade } from '../services/coinDCXEmailParser';
import { StocksService } from '../services/stocksService';
import { isPdfServiceAvailable } from '../services/pdfParsingClient';
import { parsePdfBatch, parsePdfBatchLocally, PdfBatchResult } from '../services/emailPdfParsing';
import { parseSafeGoldLeaseStatement, ParsedGoldLease } from '../services/safegoldLeaseParser';
import { parseSafeGoldInvoice } from '../services/safegoldInvoiceParser';
import { extractTextFromPdf } from '../services/pdfParser';
import { decrypt } from '../utils/encryption';
import {
  loadCustomPdfPasswords,
  encryptCustomPdfPasswords,
  sanitizeCustomPdfPasswords,
} from '../utils/customPasswords';
import config from '../config';
import { emailImportSchema } from '../schemas/emailIntegration';
import { sendPush } from '../services/pushService';
import logger from '../utils/logger';

interface RustMfTx {
  date: string;
  fund_name: string;
  transaction_type: string;
  units: number;
  nav: number;
  amount: number;
}

interface RustGoldTx {
  date: string;
  transaction_type: string;
  grams: number;
  amount: number;
  gold_price: number;
  tax: number;
}

function mfTransactionFromRust(tx: RustMfTx): ParsedMFTransaction {
  return {
    date: new Date(tx.date),
    fundName: tx.fund_name,
    type: tx.transaction_type as ParsedMFTransaction['type'],
    numOfUnits: tx.units,
    fundPrice: tx.nav,
    amount: tx.amount,
  };
}

function goldTransactionFromRust(tx: RustGoldTx): ParsedGoldTransaction {
  return {
    date: new Date(tx.date),
    type: tx.transaction_type as ParsedGoldTransaction['type'],
    quantity: tx.grams,
    amount: tx.amount,
    goldPrice: tx.gold_price,
    tax: tx.tax,
    platform: 'SafeGold',
  };
}

type SyncSource = 'cdsl' | 'safegold' | 'coindcx';
const ALL_SYNC_SOURCES: SyncSource[] = ['cdsl', 'safegold', 'coindcx'];

interface SyncSourceReport {
  new: number;
  duplicatesSkipped: number;
  errors: string[];
}

function parseRequestedSources(raw: unknown): SyncSource[] {
  if (!Array.isArray(raw)) return ALL_SYNC_SOURCES;
  const wanted = raw.filter((value): value is SyncSource =>
    ALL_SYNC_SOURCES.includes(value as SyncSource)
  );
  return wanted.length > 0 ? wanted : ALL_SYNC_SOURCES;
}

function sourceWatermark(
  integration: Record<string, unknown>,
  source: SyncSource
): Date | undefined {
  const stored = integration.lastSyncAt;
  if (stored && typeof stored === 'object' && !(stored instanceof Date)) {
    const perSource = (stored as Record<string, unknown>)[source];
    return perSource ? new Date(perSource as string) : undefined;
  }
  return stored ? new Date(stored as string) : undefined;
}

function watermarkMapFrom(integration: Record<string, unknown>): Record<string, Date> {
  const stored = integration.lastSyncAt;
  if (stored && typeof stored === 'object' && !(stored instanceof Date)) {
    return { ...(stored as Record<string, Date>) };
  }
  if (!stored) return {};
  const legacy = new Date(stored as string);
  return { cdsl: legacy, safegold: legacy, coindcx: legacy };
}

async function writeSourceWatermarks(
  db: ReturnType<typeof database.getDb>,
  userId: ObjectId,
  integrations: Record<string, unknown>[],
  sources: SyncSource[],
  at: Date
): Promise<void> {
  for (const integration of integrations) {
    const map = watermarkMapFrom(integration);
    for (const source of sources) map[source] = at;
    await db
      .collection('emailIntegrations')
      .updateOne({ userId, email: integration.email as string }, { $set: { lastSyncAt: map } });
  }
}

// ─── Wake PDF Parser ──────────────────────────────────────────────────────────
// Fires a health-check at the Rust service in the background so its cold start
// happens while the user is reading the integrations page, not when they sync.

export async function wakePdfParser(_req: Request, res: Response) {
  if (isPdfServiceAvailable()) {
    void axios.get(`${config.PDF_PARSING_SERVICE_URL}/health`).catch(() => {
      // Intentionally swallowed — this is best-effort pre-warming only
    });
  }
  res.status(200).json({ success: true });
}

// ─── OAuth Connect ────────────────────────────────────────────────────────────

export async function oauthConnect(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const authUrl = GmailClient.getAuthUrl(createGmailOAuthState(user.userId));
    res.json({ success: true, data: { authUrl } });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to generate auth URL';
    res.status(500).json({ success: false, message: msg });
  }
}

// ─── OAuth Callback ───────────────────────────────────────────────────────────

const OAUTH_STATE_INVALID_MESSAGE =
  'The Gmail connection link expired or was tampered with. Please try connecting again.';
const OAUTH_SESSION_MISMATCH_MESSAGE =
  'Sign in to My Finances with the account you started from, then connect Gmail again.';

function redirectWithEmailError(res: Response, message: string) {
  res.redirect(`${getFrontendUrl()}/integrations?emailError=${encodeURIComponent(message)}`);
}

async function cookieSessionUserId(req: Request): Promise<string | null> {
  const { token, fromCookie } = extractRequestToken(req);
  if (!token || !fromCookie) return null;
  const payload = await verifyActiveAuthToken(token);
  return payload?.userId ?? null;
}

export async function oauthCallback(req: Request, res: Response) {
  try {
    const { code, state, error } = req.query;

    if (error) {
      redirectWithEmailError(res, String(error));
      return;
    }

    if (!code || typeof code !== 'string' || !state || typeof state !== 'string') {
      redirectWithEmailError(res, 'missing_params');
      return;
    }

    const userId = readGmailOAuthStateUserId(state);
    if (!userId || !ObjectId.isValid(userId)) {
      redirectWithEmailError(res, OAUTH_STATE_INVALID_MESSAGE);
      return;
    }

    if ((await cookieSessionUserId(req)) !== userId) {
      redirectWithEmailError(res, OAUTH_SESSION_MISMATCH_MESSAGE);
      return;
    }

    const { encryptedRefreshToken, email } = await GmailClient.exchangeCode(code);

    const db = database.getDb();
    // Upsert keyed on (userId, email) so multiple Gmail accounts can be linked.
    // Preserve existing lastSyncAt and safegoldSender on re-auth — only reset them on first connect.
    await db.collection('emailIntegrations').updateOne(
      { userId: new ObjectId(userId), email },
      {
        $set: {
          userId: new ObjectId(userId),
          email,
          refreshToken: encryptedRefreshToken,
          linkedAt: new Date(),
        },
        $setOnInsert: {
          lastSyncAt: null,
          safegoldSender: 'estatements@safegold.in',
        },
      },
      { upsert: true }
    );

    res.redirect(`${getFrontendUrl()}/integrations?emailConnected=true`);
  } catch (err: unknown) {
    logger.error({ err }, 'OAuth callback error');
    const msg = encodeURIComponent(err instanceof Error ? err.message : 'oauth_failed');
    res.redirect(`${getFrontendUrl()}/integrations?emailError=${msg}`);
  }
}

// ─── Status ───────────────────────────────────────────────────────────────────

export async function getStatus(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const db = database.getDb();
    const integrations = await db
      .collection('emailIntegrations')
      .find({ userId: new ObjectId(user.userId) })
      .toArray();

    if (integrations.length === 0) {
      res.json({ success: true, data: { connected: false, accounts: [] } });
      return;
    }

    res.json({
      success: true,
      data: {
        connected: true,
        accounts: integrations.map((i) => ({
          email: i.email,
          lastSyncAt: i.lastSyncAt,
          safegoldSender: i.safegoldSender ?? 'estatements@safegold.in',
        })),
      },
    });
  } catch (err) {
    logger.error({ err }, 'Get email integration status error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Reset Sync ───────────────────────────────────────────────────────────────

export async function resetSync(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const { email } = req.body;
    if (!email || typeof email !== 'string') {
      res.status(400).json({ success: false, message: 'email is required' });
      return;
    }
    const sources = parseRequestedSources(req.body?.sources);
    const resetsEverySource = sources.length === ALL_SYNC_SOURCES.length;

    const db = database.getDb();
    const filter = { userId: new ObjectId(user.userId), email };
    if (resetsEverySource) {
      await db.collection('emailIntegrations').updateOne(filter, { $set: { lastSyncAt: null } });
    } else {
      const unset = Object.fromEntries(sources.map((source) => [`lastSyncAt.${source}`, '']));
      await db.collection('emailIntegrations').updateOne(filter, { $unset: unset });
    }
    res.json({ success: true, message: 'Sync history cleared — next sync will fetch all emails' });
  } catch (err) {
    logger.error({ err }, 'Reset sync error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Disconnect ───────────────────────────────────────────────────────────────

export async function disconnect(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const email = req.query.email as string | undefined;
    if (!email) {
      res.status(400).json({ success: false, message: 'email query param is required' });
      return;
    }

    const db = database.getDb();
    await db
      .collection('emailIntegrations')
      .deleteOne({ userId: new ObjectId(user.userId), email });
    res.json({ success: true, message: 'Gmail account removed' });
  } catch (err) {
    logger.error({ err }, 'Disconnect error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Update SafeGold Sender ───────────────────────────────────────────────────

export async function updateSettings(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const { email, safegoldSender } = req.body;
    if (!email || typeof email !== 'string') {
      res.status(400).json({ success: false, message: 'email is required' });
      return;
    }
    if (safegoldSender && typeof safegoldSender === 'string') {
      const db = database.getDb();
      await db
        .collection('emailIntegrations')
        .updateOne({ userId: new ObjectId(user.userId), email }, { $set: { safegoldSender } });
    }
    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, 'Update settings error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Custom PDF Passwords ─────────────────────────────────────────────────────
// User-level passwords tried (in addition to the derived defaults) when opening
// password-protected PDFs across all parse flows. Stored AES-256-GCM encrypted.

export async function getCustomPasswords(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const passwords = await loadCustomPdfPasswords(user.userId);
    res.json({ success: true, data: { passwords } });
  } catch (err) {
    logger.error({ err }, 'Get custom passwords error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

export async function updateCustomPasswords(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    let passwords: string[];
    try {
      passwords = sanitizeCustomPdfPasswords(req.body?.passwords);
    } catch (validationErr) {
      res.status(400).json({
        success: false,
        message: validationErr instanceof Error ? validationErr.message : 'Invalid passwords',
      });
      return;
    }

    const db = database.getDb();
    await db
      .collection('users')
      .updateOne(
        { _id: new ObjectId(user.userId) },
        { $set: { customPdfPasswords: encryptCustomPdfPasswords(passwords) } }
      );

    res.json({ success: true, data: { passwords } });
  } catch (err) {
    logger.error({ err }, 'Update custom passwords error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Sync ─────────────────────────────────────────────────────────────────────

export async function syncEmails(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const db = database.getDb();
    const userId = new ObjectId(user.userId);

    const integrations = await db.collection('emailIntegrations').find({ userId }).toArray();
    if (integrations.length === 0) {
      res.status(400).json({ success: false, message: 'No Gmail account linked' });
      return;
    }

    const userDoc = await db.collection('users').findOne({ _id: userId });
    if (!userDoc) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    const sources = parseRequestedSources(req.body?.sources);

    // Create the job record and return its ID immediately — the actual work
    // happens in the background so the HTTP response is never held open.
    const jobId = new ObjectId().toHexString();
    await db.collection('syncJobs').insertOne({
      _id: new ObjectId(jobId),
      userId,
      status: 'processing',
      createdAt: new Date(),
    });

    res.status(202).json({ success: true, data: { jobId } });

    void runSyncInBackground(jobId, userId, userDoc, integrations, db, sources);
  } catch (err) {
    logger.error({ err }, 'Sync error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Sync Status ──────────────────────────────────────────────────────────────

export async function getSyncJobStatus(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const { jobId } = req.params;
    const db = database.getDb();

    const job = await db.collection('syncJobs').findOne({
      _id: new ObjectId(jobId),
      userId: new ObjectId(user.userId),
    });

    if (!job) {
      res.status(404).json({ success: false, message: 'Job not found' });
      return;
    }

    res.json({
      success: true,
      data: { status: job.status, result: job.result ?? null, error: job.error ?? null },
    });
  } catch (err) {
    logger.error({ err }, 'Get sync job status error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Cancel Sync ─────────────────────────────────────────────────────────────

export async function cancelSync(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const { jobId } = req.params;
    const db = database.getDb();
    const result = await db
      .collection('syncJobs')
      .updateOne(
        { _id: new ObjectId(jobId), userId: new ObjectId(user.userId), status: 'processing' },
        { $set: { status: 'cancelled', completedAt: new Date() } }
      );

    if (result.matchedCount === 0) {
      res.status(404).json({ success: false, message: 'Job not found or already completed' });
      return;
    }

    res.json({ success: true });
  } catch (err) {
    logger.error({ err }, 'Cancel sync error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Background sync worker ───────────────────────────────────────────────────

async function runSyncInBackground(
  jobId: string,
  userId: ObjectId,
  userDoc: Record<string, unknown>,
  integrations: Record<string, unknown>[],
  db: ReturnType<typeof database.getDb>,
  sources: SyncSource[] = ALL_SYNC_SOURCES
) {
  const wanted = new Set(sources);
  const cdslPassword = derivesCdslPassword(userDoc.panNumber as string | undefined);
  const safegoldPassword = derivesSafeGoldPassword(
    userDoc.name as string,
    userDoc.phone as string | undefined
  );
  const customPasswords = await loadCustomPdfPasswords(userId);

  const cdslErrors: string[] = [];
  const safegoldErrors: string[] = [];
  const coindcxErrors: string[] = [];
  const allMFTransactions: ReturnType<typeof parseCdslMFTransactions> = [];
  const allGoldTransactions: ReturnType<typeof parseSafeGoldTransactions> = [];
  const allStockHoldings: ParsedStockHolding[] = [];
  const allCryptoTrades: ParsedCoinDCXTrade[] = [];
  const allLeases: ParsedGoldLease[] = [];
  const accountSummaries: SafeGoldAccountSummary[] = [];
  logger.info(
    {
      jobId,
      accounts: integrations.length,
      sources,
      hasPan: !!cdslPassword,
      hasPhone: !!safegoldPassword,
    },
    '[Sync] Starting background sync'
  );

  try {
    for (const integration of integrations) {
      const jobDoc = await db.collection('syncJobs').findOne({ _id: new ObjectId(jobId) });
      if (jobDoc?.status === 'cancelled') {
        logger.info({ jobId }, '[Sync] Job cancelled by user, stopping early');
        return;
      }

      const cdslAfter = sourceWatermark(integration, 'cdsl');
      const safegoldAfter = sourceWatermark(integration, 'safegold');
      const coindcxAfter = sourceWatermark(integration, 'coindcx');
      const accountTag = integration.email as string;
      // Derived default first (most likely), then user custom passwords, then
      // the empty password (for unprotected PDFs). Deduped, empties stripped.
      const cdslPasswords = buildPasswordList([cdslPassword, ...customPasswords]);
      const sgPasswords = buildPasswordList([safegoldPassword, ...customPasswords]);
      const gmailClient = new GmailClient(integration.refreshToken as string);

      logger.info({ account: accountTag, sources }, '[Sync] Processing account');

      // ── CDSL ──────────────────────────────────────────────────────────────
      if (wanted.has('cdsl'))
        try {
          logger.info(
            { account: accountTag, afterDate: cdslAfter?.toISOString() },
            '[Sync] Fetching CDSL emails'
          );
          const cdslPdfs = await gmailClient.fetchPdfAttachments(
            'from:eCAS@cdslstatement.com has:attachment',
            cdslAfter
          );
          logger.info({ account: accountTag, count: cdslPdfs.length }, '[Sync] CDSL PDFs fetched');

          if (cdslPdfs.length > 0) {
            const outcome = await parsePdfBatch({
              parserType: 'cdsl_cas',
              buffers: cdslPdfs,
              passwords: cdslPasswords,
              fromRust: mfTransactionFromRust,
              parseText: parseCdslMFTransactions,
            });
            allMFTransactions.push(...outcome.transactions);
            logger.info(
              { account: accountTag, count: outcome.transactions.length, via: outcome.parsedBy },
              '[Sync] CDSL parsed'
            );
            cdslErrors.push(
              ...describePdfBatchProblems(
                `[${accountTag}] CDSL`,
                cdslPdfs.length,
                outcome,
                describeAttemptedPasswords(cdslPasswords, {
                  pan: cdslPassword,
                  custom: customPasswords,
                })
              )
            );
          }
        } catch (e) {
          const msg = `[${accountTag}] CDSL email fetch error: ${e instanceof Error ? e.message : String(e)}`;
          cdslErrors.push(msg);
          const isInvalidGrant = e instanceof Error && e.message.includes('invalid_grant');
          logger.error(
            { err: e, account: accountTag, isInvalidGrant },
            isInvalidGrant
              ? '[Sync] CDSL fetch failed — invalid_grant means the OAuth token was revoked or expired; user must reconnect Gmail'
              : '[Sync] CDSL email fetch error'
          );
        }

      // ── SafeGold statement ────────────────────────────────────────────────
      if (wanted.has('safegold'))
        try {
          const sgSender = (integration.safegoldSender as string) ?? 'estatements@safegold.in';
          logger.info(
            { account: accountTag, sender: sgSender, afterDate: safegoldAfter?.toISOString() },
            '[Sync] Fetching SafeGold statement emails'
          );
          const sgPdfs = await gmailClient.fetchPdfAttachments(
            `from:${sgSender} has:attachment`,
            safegoldAfter
          );
          logger.info(
            { account: accountTag, count: sgPdfs.length },
            '[Sync] SafeGold statement PDFs fetched'
          );

          if (sgPdfs.length > 0) {
            const outcome = await parsePdfBatchLocally({
              parserType: 'safe_gold',
              buffers: sgPdfs,
              passwords: sgPasswords,
              parseText: (text) => {
                const summary = parseSafeGoldAccountSummary(text);
                if (summary) accountSummaries.push(summary);
                return parseSafeGoldTransactions(text);
              },
            });
            allGoldTransactions.push(...outcome.transactions);
            logger.info(
              { account: accountTag, count: outcome.transactions.length, via: outcome.parsedBy },
              '[Sync] SafeGold statement parsed'
            );
            safegoldErrors.push(
              ...describePdfBatchProblems(
                `[${accountTag}] SafeGold statement`,
                sgPdfs.length,
                outcome,
                describeAttemptedPasswords(sgPasswords, {
                  derived: safegoldPassword,
                  derivedLabel: 'first 4 of name + last 4 of phone',
                  custom: customPasswords,
                })
              )
            );
          }
        } catch (e) {
          const msg = `[${accountTag}] SafeGold email fetch error: ${e instanceof Error ? e.message : String(e)}`;
          safegoldErrors.push(msg);
          const isInvalidGrant = e instanceof Error && e.message.includes('invalid_grant');
          logger.error(
            { err: e, account: accountTag, isInvalidGrant },
            isInvalidGrant
              ? '[Sync] SafeGold fetch failed — invalid_grant means the OAuth token was revoked or expired; user must reconnect Gmail'
              : '[Sync] SafeGold email fetch error'
          );
        }

      // ── SafeGold invoices ─────────────────────────────────────────────────
      if (wanted.has('safegold'))
        try {
          logger.info(
            { account: accountTag, afterDate: safegoldAfter?.toISOString() },
            '[Sync] Fetching SafeGold invoice emails'
          );
          const sgInvoicePdfs = await gmailClient.fetchPdfAttachments(
            'from:noreply@safegold.in has:attachment',
            safegoldAfter
          );
          logger.info(
            { account: accountTag, count: sgInvoicePdfs.length },
            '[Sync] SafeGold invoice PDFs fetched'
          );

          if (sgInvoicePdfs.length > 0) {
            const invoicePasswords = buildPasswordList(customPasswords);
            const outcome = await parsePdfBatch({
              parserType: 'safe_gold_invoice',
              buffers: sgInvoicePdfs,
              passwords: invoicePasswords,
              fromRust: goldTransactionFromRust,
              parseText: (text) => {
                const invoice = parseSafeGoldInvoice(text);
                return invoice ? [invoice] : [];
              },
            });
            allGoldTransactions.push(...outcome.transactions);
            logger.info(
              { account: accountTag, count: outcome.transactions.length, via: outcome.parsedBy },
              '[Sync] SafeGold invoices parsed'
            );
            safegoldErrors.push(
              ...describePdfBatchProblems(
                `[${accountTag}] SafeGold invoice`,
                sgInvoicePdfs.length,
                outcome,
                describeAttemptedPasswords(invoicePasswords, { custom: customPasswords }),
                { zeroTransactionsIsExpected: true }
              )
            );
          }
        } catch (e) {
          const msg = `[${accountTag}] SafeGold invoice fetch error: ${e instanceof Error ? e.message : String(e)}`;
          safegoldErrors.push(msg);
          const isInvalidGrant = e instanceof Error && e.message.includes('invalid_grant');
          logger.error(
            { err: e, account: accountTag, isInvalidGrant },
            isInvalidGrant
              ? '[Sync] SafeGold invoice fetch failed — invalid_grant; user must reconnect Gmail'
              : '[Sync] SafeGold invoice fetch error'
          );
        }

      // ── SafeGold lease statements (monthly payout PDF) ────────────────────
      if (wanted.has('safegold'))
        try {
          const leasePdfs = await gmailClient.fetchPdfAttachments(
            'from:noreply@safegold.in subject:"Lease Monthly Yield Payout" has:attachment',
            safegoldAfter
          );
          logger.info(
            { account: accountTag, count: leasePdfs.length },
            '[Sync] SafeGold lease statement PDFs fetched'
          );

          if (leasePdfs.length > 0) {
            const leasePasswords = buildPasswordList([safegoldPassword, ...customPasswords]);
            const outcome = await parsePdfBatchLocally({
              parserType: 'safe_gold_lease',
              buffers: leasePdfs,
              passwords: leasePasswords,
              parseText: parseSafeGoldLeaseStatement,
            });
            allLeases.push(...outcome.transactions);
            safegoldErrors.push(
              ...describePdfBatchProblems(
                `[${accountTag}] SafeGold lease statement`,
                leasePdfs.length,
                outcome,
                describeAttemptedPasswords(leasePasswords, {
                  derived: safegoldPassword,
                  derivedLabel: 'first 4 of name + last 4 of phone',
                  custom: customPasswords,
                })
              )
            );
          }
        } catch (e) {
          safegoldErrors.push(
            `[${accountTag}] SafeGold lease statement fetch error: ${errorMessage(e)}`
          );
          logger.error({ err: e, account: accountTag }, '[Sync] SafeGold lease statement error');
        }

      // ── SafeGold metal lease applied (bailment PDF, unprotected) ──────────
      if (wanted.has('safegold'))
        try {
          const bailmentMessages = await gmailClient.fetchStatementMessages(
            'from:noreply@safegold.in subject:"Metal lease applied"',
            safegoldAfter
          );
          logger.info(
            { account: accountTag, count: bailmentMessages.length },
            '[Sync] SafeGold metal-lease-applied emails fetched'
          );
          for (const message of bailmentMessages) {
            for (const file of message.pdfFiles) {
              try {
                const text = await extractTextFromPdf(file.data, ['']);
                const context: BailmentContext = {
                  commitId: commitIdFromFilename(file.filename) ?? message.messageId,
                  appliedOn: message.receivedAt,
                };
                const lease = parseBailmentPdf(text, context);
                if (lease) allLeases.push(lease);
              } catch (e) {
                logger.warn(
                  { err: e, account: accountTag, messageId: message.messageId },
                  '[Sync] Could not read a metal-lease-applied PDF'
                );
              }
            }
          }
        } catch (e) {
          safegoldErrors.push(
            `[${accountTag}] SafeGold metal-lease-applied fetch error: ${errorMessage(e)}`
          );
          logger.error(
            { err: e, account: accountTag },
            '[Sync] SafeGold metal-lease-applied error'
          );
        }

      // ── CoinDCX (email body, not PDF — always in Node.js) ─────────────────
      if (wanted.has('coindcx'))
        try {
          logger.info(
            { account: accountTag, afterDate: coindcxAfter?.toISOString() },
            '[Sync] Fetching CoinDCX trade emails'
          );
          const cdxBodies = await gmailClient.fetchEmailBodies(
            'from:no-reply@coindcx.com subject:"CoinDCX Trade Executed"',
            coindcxAfter
          );
          logger.info(
            { account: accountTag, count: cdxBodies.length },
            '[Sync] CoinDCX emails fetched'
          );

          for (const body of cdxBodies) {
            try {
              const trade = parseCoinDCXTradeEmail(body);
              if (trade) {
                allCryptoTrades.push(trade);
                logger.info(
                  { account: accountTag, coin: trade.coinSymbol, date: trade.date },
                  '[Sync] CoinDCX trade parsed'
                );
              }
            } catch (e) {
              const msg = `[${accountTag}] CoinDCX parse error: ${e instanceof Error ? e.message : String(e)}`;
              coindcxErrors.push(msg);
              logger.error({ err: e, account: accountTag }, '[Sync] CoinDCX email parse error');
            }
          }
        } catch (e) {
          const msg = `[${accountTag}] CoinDCX fetch error: ${e instanceof Error ? e.message : String(e)}`;
          coindcxErrors.push(msg);
          const isInvalidGrant = e instanceof Error && e.message.includes('invalid_grant');
          logger.error(
            { err: e, account: accountTag, isInvalidGrant },
            isInvalidGrant
              ? '[Sync] CoinDCX fetch failed — invalid_grant; user must reconnect Gmail'
              : '[Sync] CoinDCX fetch error'
          );
        }
    }

    // ── Deduplicate and resolve names ────────────────────────────────────────
    const canonicalMF = await canonicalizeMFNames(db, userId, allMFTransactions);
    const { newMF, skippedMF } = await deduplicateMF(db, userId, canonicalMF);
    const { newGold, skippedGold } = await deduplicateGold(db, userId, allGoldTransactions);

    const dedupedHoldings = deduplicateHoldingsList(allStockHoldings);
    const canonicalStocks = await canonicalizeStockNames(db, userId, dedupedHoldings);
    const { newStocks, skippedStocks } = await deduplicateStocks(db, userId, canonicalStocks);

    const { newCrypto, skippedCrypto } = await deduplicateCrypto(db, userId, allCryptoTrades);

    await saveGoldLeaseSnapshot(db, userId, allLeases, accountSummaries);

    const now = new Date();
    await writeSourceWatermarks(db, userId, integrations, sources, now);

    const combinedErrors = [...cdslErrors, ...safegoldErrors, ...coindcxErrors];
    const perSource: Partial<Record<SyncSource, SyncSourceReport>> = {};
    if (wanted.has('cdsl')) {
      perSource.cdsl = {
        new: newMF.length + newStocks.length,
        duplicatesSkipped: skippedMF + skippedStocks,
        errors: cdslErrors,
      };
    }
    if (wanted.has('safegold')) {
      perSource.safegold = {
        new: newGold.length,
        duplicatesSkipped: skippedGold,
        errors: safegoldErrors,
      };
    }
    if (wanted.has('coindcx')) {
      perSource.coindcx = {
        new: newCrypto.length,
        duplicatesSkipped: skippedCrypto,
        errors: coindcxErrors,
      };
    }

    logger.info(
      {
        jobId,
        sources,
        newMF: newMF.length,
        newGold: newGold.length,
        newStocks: newStocks.length,
        newCrypto: newCrypto.length,
        skipped: skippedMF + skippedGold + skippedStocks + skippedCrypto,
        errorCount: combinedErrors.length,
        errors: combinedErrors,
      },
      '[Sync] Sync complete'
    );

    await db.collection('syncJobs').updateOne(
      { _id: new ObjectId(jobId) },
      {
        $set: {
          status: 'done',
          completedAt: new Date(),
          result: {
            mutualFunds: newMF,
            gold: newGold,
            stocks: newStocks,
            crypto: newCrypto,
            duplicatesSkipped: skippedMF + skippedGold + skippedStocks + skippedCrypto,
            errors: combinedErrors,
            perSource,
          },
        },
      }
    );

    const importedCount = newMF.length + newGold.length + newStocks.length + newCrypto.length;
    await sendPush(userId.toString(), {
      title: 'Email import finished',
      body: importedCount
        ? `${importedCount} new ${importedCount === 1 ? 'transaction' : 'transactions'} imported`
        : 'No new transactions found',
      url: '/integrations',
      tag: 'email-sync',
    });
  } catch (err) {
    logger.error({ err }, `[syncJob:${jobId}] Unhandled error`);
    await db.collection('syncJobs').updateOne(
      { _id: new ObjectId(jobId) },
      {
        $set: {
          status: 'failed',
          completedAt: new Date(),
          error: err instanceof Error ? err.message : 'Internal error',
        },
      }
    );

    await sendPush(userId.toString(), {
      title: 'Email import failed',
      body: 'The sync could not finish. Open the app to retry.',
      url: '/integrations',
      tag: 'email-sync',
    });
  }
}

// ─── Import ───────────────────────────────────────────────────────────────────

export async function importTransactions(req: Request, res: Response) {
  try {
    const user = getUserFromRequest(req);
    if (!user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const parsedImport = emailImportSchema.safeParse(req.body ?? {});
    if (!parsedImport.success) {
      res.status(400).json({
        success: false,
        message: 'Validation error',
        errors: parsedImport.error.issues,
      });
      return;
    }

    const { mutualFunds, gold, stocks, crypto } = parsedImport.data;
    const userId = new ObjectId(user.userId);
    const db = database.getDb();

    let importedMF = 0;
    let importedGold = 0;
    let importedStocks = 0;
    let importedCrypto = 0;

    // Import MF transactions
    if (mutualFunds.length > 0) {
      // Normalize names then final dedup before insert
      const canonicalMFDocs = await canonicalizeMFNames(db, userId, mutualFunds);
      const { newMF } = await deduplicateMF(db, userId, canonicalMFDocs);
      if (newMF.length > 0) {
        await db.collection('mutualFunds').insertMany(newMF.map(docForMF(userId)));
        importedMF = newMF.length;
      }
    }

    // Import Gold transactions
    if (gold.length > 0) {
      const goldDocs: ParsedGoldTransaction[] = gold.map((tx) => ({
        ...tx,
        platform: tx.platform ?? 'SafeGold',
      }));
      const { newGold } = await deduplicateGold(db, userId, goldDocs);
      if (newGold.length > 0) {
        await db.collection('digitalGold').insertMany(newGold.map(docForGold(userId)));
        importedGold = newGold.length;
      }
    }

    // Import Stock holdings
    if (stocks.length > 0) {
      const { newStocks } = await deduplicateStocks(db, userId, stocks);
      if (newStocks.length > 0) {
        await db.collection('stocks').insertMany(newStocks.map(docForStock(userId)));
        importedStocks = newStocks.length;
      }
    }

    // Import Crypto trades
    if (crypto.length > 0) {
      const { newCrypto } = await deduplicateCrypto(db, userId, crypto);
      if (newCrypto.length > 0) {
        await db.collection('crypto').insertMany(newCrypto.map(docForCrypto(userId)));
        importedCrypto = newCrypto.length;
      }
    }

    res.json({
      success: true,
      data: {
        importedMF,
        importedGold,
        importedStocks,
        importedCrypto,
        total: importedMF + importedGold + importedStocks + importedCrypto,
      },
    });
  } catch (err) {
    logger.error({ err }, 'Import error');
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
}

// ─── Fund name canonicalization ───────────────────────────────────────────────
// CDSL uses full AMFI names ("Motilal Oswal Midcap Fund - Direct Plan Growth")
// while users may store short names ("Motilal Oswal Midcap Direct Growth").
// We normalize both and pick the highest-similarity existing name so that
// imported transactions share the same fundName key used for MFAPI NAV lookups.

async function canonicalizeMFNames(
  db: ReturnType<typeof import('../database').default.getDb>,
  userId: ObjectId,
  txns: ReturnType<typeof parseCdslMFTransactions>
): Promise<ReturnType<typeof parseCdslMFTransactions>> {
  const [mfNames, infoNames] = await Promise.all([
    db.collection('mutualFunds').distinct('fundName', { userId }),
    db.collection('mutualFundsInfo').distinct('fundName', { userId }),
  ]);
  const existingNames = [...new Set([...mfNames, ...infoNames])] as string[];

  // Resolve each *unique* incoming fund name exactly once. An irregular investor
  // has many transactions for the same fund; resolving per-transaction (and worse,
  // concurrently via Promise.all) made every transaction race past the existsInfo
  // check and insert its own duplicate mutualFundsInfo row. Deduping the inputs and
  // running sequentially guarantees one info row per fund.
  const uniqueNames = [...new Set(txns.map((tx) => tx.fundName))];

  // input CDSL name → resolved canonical name
  const canonicalByInput = new Map<string, string>();
  // canonical name → scheme code, for funds that need a mutualFundsInfo row created
  const infoToCreate = new Map<string, number>();

  for (const inputName of uniqueNames) {
    // 1. Try local DB match (user may have entered a different short name)
    let bestName = '';
    let bestScore = 0;
    for (const name of existingNames) {
      const score = fundNameSimilarity(inputName, name);
      if (score > bestScore) {
        bestScore = score;
        bestName = name;
      }
    }

    if (bestScore >= 0.6) {
      if (bestName !== inputName) {
        logger.info(
          `[Email Import] Fund name mapped (local): "${inputName}" → "${bestName}" (score: ${bestScore.toFixed(2)})`
        );
      }
      canonicalByInput.set(inputName, bestName);
      continue;
    }

    // 2. Brand new fund — look up correct name from MFAPI so NAV fetches work
    const mfapiMatch = await lookupMFAPIScheme(inputName);
    if (mfapiMatch) {
      logger.info(
        `[Email Import] Fund name mapped (MFAPI): "${inputName}" → "${mfapiMatch.schemeName}"`
      );
      canonicalByInput.set(inputName, mfapiMatch.schemeName);
      infoToCreate.set(mfapiMatch.schemeName, mfapiMatch.schemeCode);
      // Treat as existing so later unique names that resolve to the same fund map locally
      existingNames.push(mfapiMatch.schemeName);
      continue;
    }

    // 3. No match anywhere — keep CDSL name as fallback
    logger.info(`[Email Import] No MFAPI match for "${inputName}" — keeping CDSL name`);
    canonicalByInput.set(inputName, inputName);
  }

  // Auto-create one mutualFundsInfo per new fund so NAV history is immediately
  // fetchable. Sequential + deduped by canonical name → never inserts duplicates.
  for (const [fundName, schemeNumber] of infoToCreate) {
    const existsInfo = await db.collection('mutualFundsInfo').findOne({ userId, fundName });
    if (!existsInfo) {
      await db.collection('mutualFundsInfo').insertOne({
        userId,
        fundName,
        schemeNumber,
        sipAmount: 0,
        platform: 'CDSL',
        date: new Date(),
      });
      logger.info(
        `[Email Import] Auto-created mutualFundsInfo for "${fundName}" (scheme: ${schemeNumber})`
      );
    }
  }

  return txns.map((tx) => ({ ...tx, fundName: canonicalByInput.get(tx.fundName) ?? tx.fundName }));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getFrontendUrl(): string {
  return config.NODE_ENV === 'production'
    ? 'https://www.my-finances.site'
    : 'http://localhost:3000';
}

function derivesCdslPassword(encryptedPan: string | undefined): string {
  if (!encryptedPan) return '';
  try {
    return decrypt(encryptedPan).toUpperCase();
  } catch {
    return '';
  }
}

function derivesSafeGoldPassword(name: string, phone: string | undefined): string {
  if (!name || !phone) return '';
  const first4 = name.replace(/\s+/g, '').slice(0, 4).toUpperCase();
  const last4 = phone.slice(-4);
  return first4 + last4;
}

/**
 * Builds the ordered list of passwords to try: the given non-empty candidates
 * (deduped, in order) followed by the empty password for unprotected PDFs.
 */
function buildPasswordList(candidates: string[]): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const c of candidates) {
    if (c && !seen.has(c)) {
      seen.add(c);
      list.push(c);
    }
  }
  list.push(''); // always attempt no-password for unprotected PDFs
  return list;
}

/**
 * Renders the attempted passwords for a failure message so the user can see
 * exactly which password was being formed and tried. Per the user's request,
 * the full password values are shown (this is the owner's own data).
 */
function describeAttemptedPasswords(
  attempted: string[],
  ctx: { pan?: string; derived?: string; derivedLabel?: string; custom: string[] }
): string {
  const labelled = attempted.map((p) => {
    if (!p) return '(no password)';
    if (ctx.pan && p === ctx.pan) return `"${p}" (your PAN)`;
    if (ctx.derived && p === ctx.derived) return `"${p}" (${ctx.derivedLabel ?? 'derived'})`;
    if (ctx.custom.includes(p)) return `"${p}" (custom)`;
    return `"${p}"`;
  });
  return `Tried ${labelled.length} password(s): ${labelled.join(', ')}`;
}

function describePdfBatchProblems(
  label: string,
  pdfCount: number,
  outcome: PdfBatchResult<unknown>,
  attemptedPasswords: string,
  { zeroTransactionsIsExpected = false } = {}
): string[] {
  const problems: string[] = [];
  const rustFailureNote = outcome.rustError
    ? ` (PDF service unavailable: ${errorMessage(outcome.rustError)}; parsed locally instead)`
    : '';

  if (outcome.lockedPdfCount > 0) {
    problems.push(
      `${label}: could not open ${outcome.lockedPdfCount} of ${pdfCount} PDF(s) — wrong password.${rustFailureNote} ${attemptedPasswords}`
    );
  }
  if (outcome.failedPdfCount > 0) {
    problems.push(
      `${label}: ${outcome.failedPdfCount} of ${pdfCount} PDF(s) could not be read.${rustFailureNote}`
    );
  }
  const everyPdfAccountedFor = outcome.lockedPdfCount + outcome.failedPdfCount === pdfCount;
  if (outcome.transactions.length === 0 && !everyPdfAccountedFor && !zeroTransactionsIsExpected) {
    problems.push(
      `${label}: parsed ${pdfCount} PDF(s) but found 0 transactions. ` +
        `If these are password-protected, the password may be incorrect. ${attemptedPasswords}`
    );
  }
  return problems;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function deduplicateMF(
  db: ReturnType<typeof import('../database').default.getDb>,
  userId: ObjectId,
  txns: ReturnType<typeof parseCdslMFTransactions>
) {
  const newMF: typeof txns = [];
  let skippedMF = 0;

  for (const tx of txns) {
    const txDate = new Date(tx.date);
    const dateMin = new Date(txDate);
    dateMin.setDate(dateMin.getDate() - 2);
    const dateMax = new Date(txDate);
    dateMax.setDate(dateMax.getDate() + 2);

    const unitsMin = tx.numOfUnits - 0.01;
    const unitsMax = tx.numOfUnits + 0.01;

    // Don't match on fundName — user may have entered a different/shorter name.
    // numOfUnits ±0.01 + date ±2 days + type is unique enough in practice.
    const existsInDb = await db.collection('mutualFunds').findOne({
      userId,
      numOfUnits: { $gte: unitsMin, $lte: unitsMax },
      type: tx.type,
      date: { $gte: dateMin, $lte: dateMax },
    });

    if (existsInDb) {
      skippedMF++;
      continue;
    }

    // Also deduplicate within the batch itself — the same transaction can appear
    // in multiple monthly CAS PDFs (e.g. July txn shows up in July + August CAS).
    const TWO_DAYS_MS = 2 * 24 * 60 * 60 * 1000;
    const existsInBatch = newMF.some(
      (existing) =>
        existing.type === tx.type &&
        Math.abs(existing.numOfUnits - tx.numOfUnits) <= 0.01 &&
        Math.abs(new Date(existing.date).getTime() - txDate.getTime()) <= TWO_DAYS_MS
    );

    if (existsInBatch) {
      skippedMF++;
      continue;
    }

    newMF.push(tx);
  }

  return { newMF, skippedMF };
}

const GOLD_DEDUP_WINDOW_MS = 2 * 24 * 60 * 60 * 1000;
const GOLD_DEDUP_QTY_TOLERANCE = 0.01;
const LEASE_DEDUP_QTY_TOLERANCE = 0.00005;

function isLeaseRow(tx: { category?: string }): boolean {
  return !!tx.category && LEASE_CATEGORIES.includes(tx.category as GoldCategory);
}

function leaseRowDedupQuery(userId: ObjectId, tx: ParsedGoldTransaction) {
  return {
    userId,
    category: tx.category,
    borrower: tx.borrower,
    date: new Date(tx.date),
    quantity: {
      $gte: tx.quantity - LEASE_DEDUP_QTY_TOLERANCE,
      $lte: tx.quantity + LEASE_DEDUP_QTY_TOLERANCE,
    },
  };
}

function tradeRowDedupQuery(userId: ObjectId, tx: ParsedGoldTransaction) {
  const txTime = new Date(tx.date).getTime();
  return {
    userId,
    type: tx.type,
    category: { $nin: LEASE_CATEGORIES },
    quantity: {
      $gte: tx.quantity - GOLD_DEDUP_QTY_TOLERANCE,
      $lte: tx.quantity + GOLD_DEDUP_QTY_TOLERANCE,
    },
    date: {
      $gte: new Date(txTime - GOLD_DEDUP_WINDOW_MS),
      $lte: new Date(txTime + GOLD_DEDUP_WINDOW_MS),
    },
  };
}

function isSameGoldRow(a: ParsedGoldTransaction, b: ParsedGoldTransaction): boolean {
  const timeGap = Math.abs(new Date(a.date).getTime() - new Date(b.date).getTime());
  if (isLeaseRow(a) || isLeaseRow(b)) {
    return (
      a.category === b.category &&
      a.borrower === b.borrower &&
      timeGap === 0 &&
      Math.abs(a.quantity - b.quantity) <= LEASE_DEDUP_QTY_TOLERANCE
    );
  }
  return (
    a.type === b.type &&
    timeGap <= GOLD_DEDUP_WINDOW_MS &&
    Math.abs(a.quantity - b.quantity) <= GOLD_DEDUP_QTY_TOLERANCE
  );
}

async function deduplicateGold(
  db: ReturnType<typeof import('../database').default.getDb>,
  userId: ObjectId,
  txns: ParsedGoldTransaction[]
) {
  const newGold: ParsedGoldTransaction[] = [];
  let skippedGold = 0;

  for (const tx of txns) {
    const query = isLeaseRow(tx) ? leaseRowDedupQuery(userId, tx) : tradeRowDedupQuery(userId, tx);
    const existsInDb = await db.collection('digitalGold').findOne(query);
    const existsInBatch = newGold.some((existing) => isSameGoldRow(existing, tx));

    if (existsInDb || existsInBatch) {
      skippedGold++;
      continue;
    }

    newGold.push(tx);
  }

  return { newGold, skippedGold };
}

function docForMF(userId: ObjectId) {
  return (tx: ReturnType<typeof parseCdslMFTransactions>[number]) => ({
    userId,
    type: tx.type,
    date: new Date(tx.date),
    fundName: tx.fundName,
    numOfUnits: tx.numOfUnits,
    fundPrice: tx.fundPrice,
    amount: tx.amount,
    platform: 'CDSL',
  });
}

function docForGold(userId: ObjectId) {
  return (tx: ReturnType<typeof parseSafeGoldTransactions>[number]) => ({
    userId,
    type: tx.type,
    date: new Date(tx.date),
    goldPrice: tx.goldPrice,
    quantity: tx.quantity,
    amount: tx.amount,
    tax: tx.tax ?? 0,
    platform: tx.platform ?? 'SafeGold',
    category: tx.category ?? (tx.type === 'credit' ? 'purchase' : 'sale'),
    ...(tx.borrower && { borrower: tx.borrower }),
    ...(tx.leasedGrams && { leasedGrams: tx.leasedGrams }),
  });
}

async function saveGoldLeaseSnapshot(
  db: ReturnType<typeof database.getDb>,
  userId: ObjectId,
  leases: ParsedGoldLease[],
  accountSummaries: SafeGoldAccountSummary[]
) {
  const latestSummary = accountSummaries.reduce<SafeGoldAccountSummary | null>(
    (latest, summary) => (!latest || summary.asOf > latest.asOf ? summary : latest),
    null
  );

  const latestLeaseById = new Map<string, ParsedGoldLease>();
  for (const lease of leases) {
    const existing = latestLeaseById.get(lease.commitId);
    const isNewer =
      !existing ||
      (lease.statementMonth?.getTime() ?? 0) >= (existing.statementMonth?.getTime() ?? 0);
    if (isNewer) latestLeaseById.set(lease.commitId, lease);
  }

  if (latestLeaseById.size === 0 && !latestSummary) return;

  const updatedAt = new Date();
  const leaseWrites = [...latestLeaseById.values()].map((lease) => {
    const isStub = lease.statementMonth === null && lease.payouts.length === 0;
    if (isStub) {
      // A "metal lease applied" bailment stub seeds the lease the day it starts,
      // before any monthly payout statement exists. Never let a later re-synced
      // stub overwrite the richer payout data a monthly statement has filled in.
      const { payouts, earnedGrams, remainingPayouts, statementMonth, ...stub } = lease;
      return {
        updateOne: {
          filter: { userId, commitId: lease.commitId },
          update: {
            $set: { ...stub, userId, platform: 'SafeGold', updatedAt },
            $setOnInsert: { payouts, earnedGrams, remainingPayouts, statementMonth },
          },
          upsert: true,
        },
      };
    }
    return {
      updateOne: {
        filter: { userId, commitId: lease.commitId },
        update: { $set: { ...lease, userId, platform: 'SafeGold', updatedAt } },
        upsert: true,
      },
    };
  });
  if (leaseWrites.length > 0) {
    await db.collection('goldLeases').bulkWrite(leaseWrites);
  }

  if (!latestSummary) return;
  const summaries = db.collection('goldAccountSummaries');
  const stored = await summaries.findOne({ userId, platform: 'SafeGold' });
  if (stored && new Date(stored.asOf) > latestSummary.asOf) return;
  await summaries.updateOne(
    { userId, platform: 'SafeGold' },
    { $set: { ...latestSummary, userId, platform: 'SafeGold', updatedAt } },
    { upsert: true }
  );
}

// ─── Stock Holdings Helpers ───────────────────────────────────────────────────

interface CanonicalStockHolding {
  stockName: string; // Yahoo Finance symbol (e.g. "MSTCLTD.NS")
  numOfShares: number;
  marketPrice: number;
  amount: number;
  date: Date;
  type: 'credit';
}

/**
 * Collapse duplicate holdings from multiple monthly CAS PDFs.
 * Keep the entry with the largest numOfShares (most recent snapshot).
 */
function deduplicateHoldingsList(holdings: ParsedStockHolding[]): ParsedStockHolding[] {
  const map = new Map<string, ParsedStockHolding>();
  for (const h of holdings) {
    const key = h.isin;
    const existing = map.get(key);
    if (!existing || h.numOfShares > existing.numOfShares) {
      map.set(key, h);
    }
  }
  return [...map.values()];
}

/**
 * Map CDSL company names to Yahoo Finance NSE symbols.
 * Skips stocks that already have any transaction in the DB (user already tracks them).
 */
async function canonicalizeStockNames(
  db: ReturnType<typeof import('../database').default.getDb>,
  userId: ObjectId,
  holdings: ParsedStockHolding[]
): Promise<CanonicalStockHolding[]> {
  const existingNames = (await db
    .collection('stocks')
    .distinct('stockName', { userId })) as string[];

  const existingSet = new Set(existingNames.map((n) => n.replace(/\.NS$/i, '').toUpperCase()));

  const results: CanonicalStockHolding[] = [];

  for (const holding of holdings) {
    let symbol: string | null = null;

    try {
      const searchResults = await StocksService.searchStocks(holding.companyName);
      if (searchResults.length > 0) {
        symbol = searchResults[0].symbol; // e.g. "MSTCLTD.NS"
      }
    } catch {
      logger.info(`[Email Import] Yahoo Finance search failed for "${holding.companyName}"`);
    }

    const resolvedName = symbol ?? holding.companyName;
    const resolvedKey = resolvedName.replace(/\.NS$/i, '').toUpperCase();

    // Skip stocks the user already tracks (any existing transaction for that symbol)
    if (existingSet.has(resolvedKey)) {
      logger.info(`[Email Import] Stock "${resolvedName}" already in DB — skipping`);
      continue;
    }

    if (symbol && symbol !== holding.companyName) {
      logger.info(`[Email Import] Stock name mapped: "${holding.companyName}" → "${symbol}"`);
    }

    results.push({
      stockName: resolvedName,
      numOfShares: holding.numOfShares,
      marketPrice: holding.marketPrice,
      amount: holding.amount,
      date: holding.date,
      type: 'credit',
    });
  }

  return results;
}

async function deduplicateStocks(
  db: ReturnType<typeof import('../database').default.getDb>,
  userId: ObjectId,
  holdings: CanonicalStockHolding[]
) {
  const newStocks: CanonicalStockHolding[] = [];
  let skippedStocks = 0;

  for (const h of holdings) {
    const symbolBase = h.stockName.replace(/\.NS$/i, '');

    // Match with or without .NS suffix
    const existsInDb = await db.collection('stocks').findOne({
      userId,
      stockName: { $in: [h.stockName, symbolBase, `${symbolBase}.NS`] },
    });

    if (existsInDb) {
      skippedStocks++;
      continue;
    }

    const existsInBatch = newStocks.some((s) => s.stockName.replace(/\.NS$/i, '') === symbolBase);

    if (existsInBatch) {
      skippedStocks++;
      continue;
    }

    newStocks.push(h);
  }

  return { newStocks, skippedStocks };
}

function docForStock(userId: ObjectId) {
  return (h: CanonicalStockHolding) => ({
    userId,
    type: h.type,
    date: new Date(h.date),
    stockName: h.stockName,
    numOfShares: h.numOfShares,
    marketPrice: h.marketPrice,
    amount: h.amount,
    platform: 'CDSL',
  });
}

async function deduplicateCrypto(
  db: ReturnType<typeof import('../database').default.getDb>,
  userId: ObjectId,
  trades: ParsedCoinDCXTrade[]
) {
  const newCrypto: ParsedCoinDCXTrade[] = [];
  let skippedCrypto = 0;

  for (const tx of trades) {
    const txDate = new Date(tx.date);
    const dateMin = new Date(txDate);
    dateMin.setDate(dateMin.getDate() - 1);
    const dateMax = new Date(txDate);
    dateMax.setDate(dateMax.getDate() + 1);

    const existsInDb = await db.collection('crypto').findOne({
      userId,
      coinSymbol: tx.coinSymbol,
      quantity: { $gte: tx.quantity - 0.0001, $lte: tx.quantity + 0.0001 },
      type: tx.type,
      date: { $gte: dateMin, $lte: dateMax },
    });

    if (existsInDb) {
      skippedCrypto++;
      continue;
    }

    const ONE_DAY_MS = 24 * 60 * 60 * 1000;
    const existsInBatch = newCrypto.some(
      (existing) =>
        existing.coinSymbol === tx.coinSymbol &&
        existing.type === tx.type &&
        Math.abs(existing.quantity - tx.quantity) <= 0.0001 &&
        Math.abs(new Date(existing.date).getTime() - txDate.getTime()) <= ONE_DAY_MS
    );

    if (existsInBatch) {
      skippedCrypto++;
      continue;
    }

    newCrypto.push(tx);
  }

  return { newCrypto, skippedCrypto };
}

function docForCrypto(userId: ObjectId) {
  return (tx: ParsedCoinDCXTrade) => ({
    userId,
    type: tx.type,
    date: new Date(tx.date),
    coinName: tx.coinName,
    coinSymbol: tx.coinSymbol,
    quantity: tx.quantity,
    coinPrice: tx.coinPrice,
    amount: tx.amount,
    platform: 'CoinDCX',
  });
}
