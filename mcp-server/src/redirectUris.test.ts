import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ALLOWED_REDIRECT_URIS,
  isAllowedRedirectUri,
  parseAllowedRedirectUris,
} from './redirectUris.js';

const defaults = parseAllowedRedirectUris(undefined);

describe('isAllowedRedirectUri', () => {
  it.each(DEFAULT_ALLOWED_REDIRECT_URIS)('allows the default client callback %s', (uri) => {
    expect(isAllowedRedirectUri(uri, defaults)).toBe(true);
  });

  it.each([
    'http://localhost:3118/callback',
    'http://localhost:65000/oauth/callback?flow=desktop',
    'http://127.0.0.1:49152/callback',
    'http://127.0.0.1/callback',
    'http://[::1]:8080/callback',
  ])('allows loopback redirect %s on any port', (uri) => {
    expect(isAllowedRedirectUri(uri, defaults)).toBe(true);
  });

  it.each([
    'https://evil.example/cb',
    'https://claude.ai.evil.example/api/mcp/auth_callback',
    'https://claude.ai/api/mcp/auth_callback/extra',
    'https://claude.ai/api/mcp/auth_callback?next=https://evil.example',
    'https://claude.ai/api/mcp/auth_callback#fragment',
    'http://claude.ai/api/mcp/auth_callback',
    'https://user:pass@claude.ai/api/mcp/auth_callback',
    'https://localhost:3118/callback',
    'http://localhost.evil.example/callback',
    'http://127.0.0.1@evil.example/callback',
    'javascript:alert(1)',
    'not a url',
    '',
  ])('rejects %s', (uri) => {
    expect(isAllowedRedirectUri(uri, defaults)).toBe(false);
  });

  it('rejects non-string values', () => {
    expect(isAllowedRedirectUri(undefined, defaults)).toBe(false);
    expect(isAllowedRedirectUri(['https://claude.ai/api/mcp/auth_callback'], defaults)).toBe(false);
  });
});

describe('parseAllowedRedirectUris', () => {
  it('adds comma-separated extra URIs to the defaults and skips invalid entries', () => {
    const allowList = parseAllowedRedirectUris(
      ' https://partner.example/oauth/callback , not a url,,'
    );

    expect(allowList).toEqual([
      ...DEFAULT_ALLOWED_REDIRECT_URIS,
      'https://partner.example/oauth/callback',
    ]);
    expect(isAllowedRedirectUri('https://partner.example/oauth/callback', allowList)).toBe(true);
    expect(isAllowedRedirectUri('https://partner.example/oauth/callback', defaults)).toBe(false);
  });
});
