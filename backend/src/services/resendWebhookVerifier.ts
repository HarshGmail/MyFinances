import { IncomingHttpHeaders } from 'http';
import { Webhook } from 'svix';

const SVIX_HEADER_NAMES = ['svix-id', 'svix-timestamp', 'svix-signature'] as const;

function readSvixHeaders(headers: IncomingHttpHeaders): Record<string, string> | null {
  const svixHeaders: Record<string, string> = {};
  for (const name of SVIX_HEADER_NAMES) {
    const value = headers[name];
    if (typeof value !== 'string' || !value) return null;
    svixHeaders[name] = value;
  }
  return svixHeaders;
}

export function verifyResendWebhook(
  rawBody: Buffer | undefined,
  headers: IncomingHttpHeaders,
  secret: string | undefined
): unknown | null {
  if (!secret || !rawBody) return null;
  const svixHeaders = readSvixHeaders(headers);
  if (!svixHeaders) return null;
  try {
    return new Webhook(secret).verify(rawBody.toString('utf8'), svixHeaders);
  } catch {
    return null;
  }
}
