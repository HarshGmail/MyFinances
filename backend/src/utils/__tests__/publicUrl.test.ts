import { describe, expect, it } from 'vitest';
import { isPublicHttpsUrl } from '../publicUrl';

describe('isPublicHttpsUrl', () => {
  it('accepts real push service endpoints', () => {
    expect(isPublicHttpsUrl('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(isPublicHttpsUrl('https://web.push.apple.com/QGx')).toBe(true);
    expect(isPublicHttpsUrl('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true);
  });

  it('rejects non-https schemes', () => {
    expect(isPublicHttpsUrl('http://fcm.googleapis.com/fcm/send/abc')).toBe(false);
    expect(isPublicHttpsUrl('file:///etc/passwd')).toBe(false);
    expect(isPublicHttpsUrl('not a url')).toBe(false);
  });

  it('rejects loopback, private and link-local hosts', () => {
    for (const url of [
      'https://localhost/x',
      'https://localhost./x',
      'https://127.0.0.1/x',
      'https://2130706433/x',
      'https://10.1.2.3/x',
      'https://172.16.0.5/x',
      'https://192.168.1.10/x',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/x',
      'https://[fd00::1]/x',
      'https://[fe80::1]/x',
      'https://[::ffff:127.0.0.1]/x',
      'https://intranet/x',
      'https://mongo.internal/x',
    ]) {
      expect(isPublicHttpsUrl(url), url).toBe(false);
    }
  });

  it('rejects credentials in the URL', () => {
    expect(isPublicHttpsUrl('https://user:pass@fcm.googleapis.com/x')).toBe(false);
  });
});
