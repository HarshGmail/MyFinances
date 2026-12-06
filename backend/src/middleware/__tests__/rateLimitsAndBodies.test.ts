import { describe, expect, it } from 'vitest';
import { clientIpKey, submittedEmailKey } from '../rateLimits';
import { routeReadsRawBody } from '../bodyParsers';

describe('clientIpKey', () => {
  it('prefers the Cloudflare client IP header', () => {
    expect(clientIpKey({ headers: { 'cf-connecting-ip': '203.0.113.9' }, ip: '10.0.0.1' })).toBe(
      '203.0.113.9'
    );
  });

  it('falls back to req.ip', () => {
    expect(clientIpKey({ headers: {}, ip: '198.51.100.4' })).toBe('198.51.100.4');
  });

  it('groups IPv6 clients by subnet', () => {
    const first = clientIpKey({ headers: {}, ip: '2001:db8:1:2::1' });
    const second = clientIpKey({ headers: {}, ip: '2001:db8:1:2::ffff' });
    expect(first).toBe(second);
  });
});

describe('submittedEmailKey', () => {
  it('normalises the submitted email', () => {
    expect(submittedEmailKey({ body: { email: '  Asha@Example.com ' } })).toBe(
      'email:asha@example.com'
    );
  });

  it('ignores non-string emails', () => {
    expect(submittedEmailKey({ body: { email: { $ne: null } } })).toBeNull();
    expect(submittedEmailKey({ body: undefined })).toBeNull();
  });
});

describe('routeReadsRawBody', () => {
  it('keeps the Resend webhook body raw for signature checks', () => {
    expect(routeReadsRawBody('/api/webhooks/email-received')).toBe(true);
    expect(routeReadsRawBody('/api/ingest/upi')).toBe(false);
  });
});
