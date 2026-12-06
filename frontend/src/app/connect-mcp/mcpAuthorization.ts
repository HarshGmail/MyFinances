export const MCP_BASE_URL = 'https://mcp.my-finances.site';

const MCP_AUTHORIZE_URL = `${MCP_BASE_URL}/oauth/authorize`;
const MCP_DENY_URL = `${MCP_BASE_URL}/oauth/deny`;
const MCP_REQUEST_URL = `${MCP_BASE_URL}/oauth/request`;
const EXPIRED_REQUEST_MESSAGE =
  'This authorization request has expired. Please try connecting again.';

export interface AuthorizationRequestDetails {
  clientName: string;
  redirectHost: string;
}

export class AuthorizationError extends Error {}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function errorMessageFrom(data: Record<string, unknown>, fallback: string): string {
  return typeof data.error === 'string' ? data.error : fallback;
}

async function postForRedirectUrl(url: string, body: Record<string, string>): Promise<string> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await readJson(res);
  if (typeof data.redirect_url !== 'string') {
    throw new AuthorizationError(errorMessageFrom(data, 'Authorization failed. Please try again.'));
  }
  return data.redirect_url;
}

export async function fetchAuthorizationRequest(
  requestId: string
): Promise<AuthorizationRequestDetails> {
  const res = await fetch(`${MCP_REQUEST_URL}/${encodeURIComponent(requestId)}`);
  const data = await readJson(res);
  if (!res.ok || typeof data.client_name !== 'string' || typeof data.redirect_host !== 'string') {
    throw new AuthorizationError(EXPIRED_REQUEST_MESSAGE);
  }
  return { clientName: data.client_name, redirectHost: data.redirect_host };
}

export function approveAuthorization(requestId: string, ingestToken: string): Promise<string> {
  return postForRedirectUrl(MCP_AUTHORIZE_URL, {
    request_id: requestId,
    ingest_token: ingestToken,
  });
}

export function denyAuthorization(requestId: string): Promise<string> {
  return postForRedirectUrl(MCP_DENY_URL, { request_id: requestId });
}
