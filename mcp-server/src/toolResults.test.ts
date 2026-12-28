import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it } from 'vitest';
import { describeBackendError, errorResult, runTool } from './toolResults.js';

function backendRejection(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', config, null, {
    status,
    statusText: '',
    headers: {},
    config,
    data,
  });
}

describe('describeBackendError', () => {
  it('includes the backend message and each validation issue', () => {
    const err = backendRejection(400, {
      message: 'Invalid idea',
      issues: [{ path: ['stop'], message: 'Expected number' }],
    });
    expect(describeBackendError(err)).toBe('HTTP 400: Invalid idea (stop: Expected number)');
  });

  it('falls back to the plain message for non-HTTP errors', () => {
    expect(describeBackendError(new Error('boom'))).toBe('boom');
  });
});

describe('runTool', () => {
  it('returns compact JSON for a successful call', async () => {
    const result = await runTool(async () => ({ ok: true, userId: 'hidden' }));
    expect(result).toEqual({ content: [{ type: 'text', text: '{"ok":true}' }] });
  });

  it('turns a rejected backend call into an error result the caller can act on', async () => {
    const result = await runTool(async () => {
      throw backendRejection(400, { message: 'Could not find a live price for FOO on NSE' });
    });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe('HTTP 400: Could not find a live price for FOO on NSE');
    expect(errorResult(new Error('x')).isError).toBe(true);
  });
});
