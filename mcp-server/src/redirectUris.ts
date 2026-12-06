export const DEFAULT_ALLOWED_REDIRECT_URIS: readonly string[] = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
  'https://chatgpt.com/connector_platform_oauth_redirect',
];

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function parseUrl(candidate: string): URL | null {
  try {
    return new URL(candidate);
  } catch {
    return null;
  }
}

function hasForbiddenParts(url: URL): boolean {
  return url.hash !== '' || url.username !== '' || url.password !== '';
}

function isLoopbackRedirect(url: URL): boolean {
  return url.protocol === 'http:' && LOOPBACK_HOSTNAMES.has(url.hostname);
}

export function parseAllowedRedirectUris(extraFromEnv: string | undefined): string[] {
  const extra = (extraFromEnv ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '' && parseUrl(entry) !== null);
  return [...new Set([...DEFAULT_ALLOWED_REDIRECT_URIS, ...extra])];
}

export function isAllowedRedirectUri(candidate: unknown, allowList: readonly string[]): boolean {
  if (typeof candidate !== 'string') return false;
  const url = parseUrl(candidate);
  if (!url || hasForbiddenParts(url)) return false;
  if (isLoopbackRedirect(url)) return true;
  return allowList.some((allowed) => parseUrl(allowed)?.href === url.href);
}
