/**
 * Minimal OAuth 2.0 Authorization Server for MCP (MCP Authorization spec, 2025-03-26).
 *
 * Flow:
 *   1. Claude.ai fetches GET /.well-known/oauth-authorization-server
 *   2. Claude.ai redirects user to GET /oauth/authorize
 *   3. MCP server redirects user to the frontend /connect-mcp page with request_id
 *   4. Frontend fetches the ingest token (user already logged in) and POSTs to /oauth/authorize
 *   5. Server stores code → ingest_token mapping, redirects back to Claude.ai
 *   6. Claude.ai posts to POST /oauth/token with code + code_verifier
 *   7. Server verifies PKCE and returns { access_token: <ingest_token>, ... }
 *   8. Claude.ai sends every MCP request with Authorization: Bearer <ingest_token>
 *   9. Existing mcpAuthMiddleware extracts it as req.ingestToken — nothing else changes.
 */

import { Router, Request, Response } from 'express';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { exchangeIngestToken, isIngestTokenRejected } from './backendClient.js';
import { ExpiringStore } from './expiringStore.js';
import { log, logError } from './logger.js';
import { isAllowedRedirectUri, parseAllowedRedirectUris } from './redirectUris.js';

const SITE_URL = (process.env.SITE_URL ?? 'https://mcp.my-finances.site').replace(/\/$/, '');
const FRONTEND_URL = (process.env.FRONTEND_URL ?? 'https://www.my-finances.site').replace(
  /\/$/,
  ''
);

// ─── In-memory stores (single process — fine for personal use) ───────────────

const ALLOWED_REDIRECT_URIS = parseAllowedRedirectUris(process.env.OAUTH_ALLOWED_REDIRECT_URIS);

const MINUTE_MS = 60 * 1000;
const REGISTERED_CLIENT_TTL_MS = 30 * 24 * 60 * MINUTE_MS;
const PENDING_REQUEST_TTL_MS = 10 * MINUTE_MS;
const PENDING_CODE_TTL_MS = 5 * MINUTE_MS;
const MAX_REGISTERED_CLIENTS = 500;
const MAX_PENDING_REQUESTS = 1000;
const MAX_PENDING_CODES = 1000;
const MAX_CLIENT_NAME_LENGTH = 100;
const DEFAULT_CLIENT_NAME = 'MCP Client';
const PKCE_S256_CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

interface RegisteredClient {
  clientName: string;
  redirectUris: string[];
}

interface PendingRequest {
  clientId?: string;
  clientName: string;
  redirectUri: string;
  state?: string;
  codeChallenge: string;
  resource?: string;
}

interface PendingCode {
  ingestToken: string;
  clientId?: string;
  redirectUri: string;
  codeChallenge: string;
  resource?: string;
}

const registeredClients = new ExpiringStore<RegisteredClient>(
  REGISTERED_CLIENT_TTL_MS,
  MAX_REGISTERED_CLIENTS
);
const pendingRequests = new ExpiringStore<PendingRequest>(
  PENDING_REQUEST_TTL_MS,
  MAX_PENDING_REQUESTS
);
const pendingCodes = new ExpiringStore<PendingCode>(PENDING_CODE_TTL_MS, MAX_PENDING_CODES);

// Prune expired entries every 10 minutes
setInterval(
  () => {
    registeredClients.pruneExpired();
    pendingRequests.pruneExpired();
    pendingCodes.pruneExpired();
  },
  10 * 60 * 1000
).unref();

function oauthError(res: Response, error: string, description: string): void {
  res.status(400).json({ error, error_description: description });
}

function buildRedirectUrl(redirectUri: string, params: Record<string, string | undefined>): string {
  const url = new URL(redirectUri);
  for (const [name, value] of Object.entries(params)) {
    if (value) url.searchParams.set(name, value);
  }
  return url.toString();
}

function redirectWithError(
  res: Response,
  redirectUri: string,
  error: string,
  description: string,
  state?: string
): void {
  res.redirect(
    302,
    buildRedirectUrl(redirectUri, { error, error_description: description, state })
  );
}

function sanitizeClientName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_CLIENT_NAME;
  const trimmed = raw.trim().slice(0, MAX_CLIENT_NAME_LENGTH);
  return trimmed === '' ? DEFAULT_CLIENT_NAME : trimmed;
}

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function pkceVerifierMatches(codeVerifier: string, codeChallenge: string): boolean {
  const computed = Buffer.from(createHash('sha256').update(codeVerifier).digest('base64url'));
  const expected = Buffer.from(codeChallenge);
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}

// ─── Router ──────────────────────────────────────────────────────────────────

const router = Router();

// RFC 9728 — OAuth Protected Resource Metadata
// Both variants point to the same resource: the /mcp endpoint.
const protectedResourceMetadata = {
  resource: `${SITE_URL}/mcp`,
  authorization_servers: [SITE_URL],
  bearer_methods_supported: ['header'],
  scopes_supported: ['claudeai'],
};

router.get('/.well-known/oauth-protected-resource', (_req: Request, res: Response) => {
  res.json(protectedResourceMetadata);
});

router.get('/.well-known/oauth-protected-resource/mcp', (_req: Request, res: Response) => {
  res.json(protectedResourceMetadata);
});

// RFC 8414 — OAuth 2.0 Authorization Server Metadata
router.get('/.well-known/oauth-authorization-server', (_req: Request, res: Response) => {
  res.json({
    issuer: SITE_URL,
    authorization_endpoint: `${SITE_URL}/oauth/authorize`,
    token_endpoint: `${SITE_URL}/oauth/token`,
    registration_endpoint: `${SITE_URL}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
  });
});

// RFC 7591 — Dynamic Client Registration
// Claude.ai registers itself before starting the OAuth flow.
router.post('/oauth/register', (req: Request, res: Response) => {
  const { client_name, redirect_uris } = (req.body ?? {}) as Record<string, unknown>;

  if (!Array.isArray(redirect_uris) || redirect_uris.length === 0) {
    logError('OAuth', 'Registration rejected — redirect_uris missing');
    oauthError(res, 'invalid_redirect_uri', 'redirect_uris must be a non-empty array');
    return;
  }
  const disallowed = redirect_uris.filter(
    (uri) => !isAllowedRedirectUri(uri, ALLOWED_REDIRECT_URIS)
  );
  if (disallowed.length > 0) {
    logError(
      'OAuth',
      `Registration rejected — redirect_uris not allowed: ${disallowed.join(', ')}`
    );
    oauthError(res, 'invalid_redirect_uri', 'One or more redirect_uris are not allowed');
    return;
  }

  const clientId = randomBytes(16).toString('hex');
  const client: RegisteredClient = {
    clientName: sanitizeClientName(client_name),
    redirectUris: redirect_uris as string[],
  };
  registeredClients.set(clientId, client);
  log('OAuth', `Client registered: ${client.clientName} → client_id=${clientId}`);
  res.status(201).json({
    client_id: clientId,
    client_name: client.clientName,
    redirect_uris: client.redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  });
});

// GET /oauth/authorize — redirect to the frontend connect page
router.get('/oauth/authorize', (req: Request, res: Response) => {
  const query = req.query as Record<string, unknown>;
  const redirectUri = asOptionalString(query.redirect_uri);
  const clientId = asOptionalString(query.client_id);
  const state = asOptionalString(query.state);
  const codeChallenge = asOptionalString(query.code_challenge);
  const codeChallengeMethod = asOptionalString(query.code_challenge_method);
  const resource = asOptionalString(query.resource);

  if (!redirectUri || !isAllowedRedirectUri(redirectUri, ALLOWED_REDIRECT_URIS)) {
    logError('OAuth', `Authorize rejected — redirect_uri not allowed: ${redirectUri ?? 'none'}`);
    oauthError(res, 'invalid_request', 'redirect_uri is missing or not allowed');
    return;
  }

  const registeredClient = clientId ? registeredClients.get(clientId) : undefined;
  if (registeredClient && !registeredClient.redirectUris.includes(redirectUri)) {
    logError('OAuth', `Authorize rejected — redirect_uri not registered for client_id=${clientId}`);
    oauthError(res, 'invalid_request', 'redirect_uri is not registered for this client');
    return;
  }

  if (query.response_type !== 'code') {
    redirectWithError(
      res,
      redirectUri,
      'unsupported_response_type',
      'Only code is supported',
      state
    );
    return;
  }
  if (!codeChallenge || !PKCE_S256_CHALLENGE_PATTERN.test(codeChallenge)) {
    redirectWithError(
      res,
      redirectUri,
      'invalid_request',
      'A valid code_challenge is required',
      state
    );
    return;
  }
  if (codeChallengeMethod !== 'S256') {
    redirectWithError(
      res,
      redirectUri,
      'invalid_request',
      'code_challenge_method must be S256',
      state
    );
    return;
  }

  const requestId = randomBytes(16).toString('hex');
  pendingRequests.set(requestId, {
    clientId,
    clientName: registeredClient?.clientName ?? DEFAULT_CLIENT_NAME,
    redirectUri,
    state,
    codeChallenge,
    resource,
  });
  log(
    'OAuth',
    `Authorize started → request_id=${requestId} client_id=${clientId ?? 'none'} resource=${resource ?? 'none'} redirect_uri=${redirectUri}`
  );

  const connectUrl = new URL(`${FRONTEND_URL}/connect-mcp`);
  connectUrl.searchParams.set('request_id', requestId);
  res.redirect(302, connectUrl.toString());
});

router.get('/oauth/request/:requestId', (req: Request, res: Response) => {
  const pending = pendingRequests.get(req.params.requestId);
  if (!pending) {
    res.status(404).json({ error: 'Authorization request expired. Please try again.' });
    return;
  }
  res.json({
    client_name: pending.clientName,
    redirect_host: new URL(pending.redirectUri).host,
  });
});

router.post('/oauth/deny', (req: Request, res: Response) => {
  const { request_id } = (req.body ?? {}) as Record<string, unknown>;
  const pending = pendingRequests.take(asOptionalString(request_id) ?? '');
  if (!pending) {
    res.status(400).json({ error: 'Authorization request expired. Please try again.' });
    return;
  }

  log('OAuth', `Authorization denied by user for client_id=${pending.clientId ?? 'none'}`);
  res.json({
    redirect_url: buildRedirectUrl(pending.redirectUri, {
      error: 'access_denied',
      error_description: 'The user denied access',
      state: pending.state,
    }),
  });
});

// POST /oauth/authorize — called by the frontend connect page with the ingest token
router.post('/oauth/authorize', (req: Request, res: Response) => {
  const { request_id, ingest_token } = (req.body ?? {}) as Record<string, unknown>;
  const requestId = asOptionalString(request_id) ?? '';

  const pending = pendingRequests.get(requestId);
  if (!pending) {
    logError('OAuth', `Authorize submitted with expired/unknown request_id=${requestId}`);
    res.status(400).json({ error: 'Authorization request expired. Please try again.' });
    return;
  }
  const ingestToken = typeof ingest_token === 'string' ? ingest_token.trim() : '';
  if (!ingestToken) {
    logError('OAuth', 'Authorize submitted with empty ingest_token');
    res.status(400).json({ error: 'Ingest token is required.' });
    return;
  }

  pendingRequests.delete(requestId);

  const code = randomBytes(32).toString('hex');
  pendingCodes.set(code, {
    ingestToken,
    clientId: pending.clientId,
    redirectUri: pending.redirectUri,
    codeChallenge: pending.codeChallenge,
    resource: pending.resource,
  });

  log('OAuth', `Token accepted — code issued, redirecting to ${new URL(pending.redirectUri).host}`);

  res.json({ redirect_url: buildRedirectUrl(pending.redirectUri, { code, state: pending.state }) });
});

function respondWithToken(res: Response, ingestToken: string): void {
  // Always bind the token to the exact MCP endpoint URL so Claude.ai sends it
  // on requests to https://mcp.my-finances.site/mcp (not just the base URL)
  const tokenResource = `${SITE_URL}/mcp`;
  res.json({
    access_token: ingestToken,
    token_type: 'Bearer', // capital B required by RFC 6750
    refresh_token: ingestToken,
    scope: 'claudeai',
    resource: tokenResource,
  });
}

async function handleRefreshGrant(refreshToken: string | undefined, res: Response): Promise<void> {
  const token = refreshToken?.trim();
  if (!token) {
    res.status(400).json({ error: 'invalid_request', error_description: 'refresh_token required' });
    return;
  }

  try {
    await exchangeIngestToken(token);
  } catch (err) {
    if (isIngestTokenRejected(err)) {
      logError('OAuth', 'Refresh rejected — ingest token was regenerated', err);
      res
        .status(400)
        .json({ error: 'invalid_grant', error_description: 'Ingest token was revoked' });
      return;
    }
    logError('OAuth', 'Refresh could not be verified — backend unreachable', err);
    res
      .status(503)
      .json({ error: 'temporarily_unavailable', error_description: 'Backend unreachable' });
    return;
  }

  log('OAuth', 'Refresh grant succeeded — reissuing access_token');
  respondWithToken(res, token);
}

// POST /oauth/token — exchange code for access_token
router.post('/oauth/token', async (req: Request, res: Response) => {
  const { grant_type, code, code_verifier, refresh_token, redirect_uri, client_id } = (req.body ??
    {}) as Record<string, string | undefined>;

  if (grant_type === 'refresh_token') {
    try {
      await handleRefreshGrant(refresh_token, res);
    } catch (err) {
      logError('OAuth', 'Refresh grant unhandled error', err);
      if (!res.headersSent) res.status(500).json({ error: 'server_error' });
    }
    return;
  }

  if (grant_type !== 'authorization_code') {
    res.status(400).json({ error: 'unsupported_grant_type' });
    return;
  }
  if (typeof code !== 'string' || !code) {
    res.status(400).json({ error: 'invalid_request', error_description: 'code required' });
    return;
  }

  const pending = pendingCodes.take(code);
  if (!pending) {
    logError('OAuth', `Token exchange failed — code expired or not found`);
    oauthError(res, 'invalid_grant', 'Code expired or not found');
    return;
  }

  if (redirect_uri !== undefined && redirect_uri !== pending.redirectUri) {
    logError('OAuth', 'Token exchange failed — redirect_uri mismatch');
    oauthError(res, 'invalid_grant', 'redirect_uri does not match the authorization request');
    return;
  }
  if (client_id !== undefined && pending.clientId !== undefined && client_id !== pending.clientId) {
    logError('OAuth', 'Token exchange failed — client_id mismatch');
    oauthError(res, 'invalid_grant', 'client_id does not match the authorization request');
    return;
  }
  if (typeof code_verifier !== 'string' || !code_verifier) {
    logError('OAuth', 'Token exchange failed — code_verifier missing');
    oauthError(res, 'invalid_grant', 'code_verifier required');
    return;
  }
  if (!pkceVerifierMatches(code_verifier, pending.codeChallenge)) {
    logError('OAuth', 'Token exchange failed — PKCE verification mismatch');
    oauthError(res, 'invalid_grant', 'PKCE verification failed');
    return;
  }

  log('OAuth', `Token exchange succeeded — issuing access_token bound to ${SITE_URL}/mcp`);

  respondWithToken(res, pending.ingestToken);
});

export default router;
