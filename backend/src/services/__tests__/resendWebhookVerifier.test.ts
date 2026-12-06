import { describe, expect, it } from 'vitest';
import { Webhook } from 'svix';
import { verifyResendWebhook } from '../resendWebhookVerifier';

const SECRET = `whsec_${Buffer.from('resend-webhook-test-secret-32byt').toString('base64')}`;
const MESSAGE_ID = 'msg_2abc';
const EVENT = {
  type: 'email.received',
  data: { email_id: 'e_1', to: ['transactions-ingest@x.y'] },
};

function signedRequest(body: string, secret = SECRET) {
  const timestamp = new Date();
  const signature = new Webhook(secret).sign(MESSAGE_ID, timestamp, body);
  return {
    rawBody: Buffer.from(body),
    headers: {
      'svix-id': MESSAGE_ID,
      'svix-timestamp': Math.floor(timestamp.getTime() / 1000).toString(),
      'svix-signature': signature,
    },
  };
}

describe('verifyResendWebhook', () => {
  it('returns the parsed event for a correctly signed body', () => {
    const { rawBody, headers } = signedRequest(JSON.stringify(EVENT));
    expect(verifyResendWebhook(rawBody, headers, SECRET)).toEqual(EVENT);
  });

  it('rejects a body changed after signing', () => {
    const { headers } = signedRequest(JSON.stringify(EVENT));
    const tampered = Buffer.from(JSON.stringify({ ...EVENT, type: 'email.sent' }));
    expect(verifyResendWebhook(tampered, headers, SECRET)).toBeNull();
  });

  it('rejects a signature made with another secret', () => {
    const otherSecret = `whsec_${Buffer.from('a-completely-different-secret-xx').toString('base64')}`;
    const { rawBody, headers } = signedRequest(JSON.stringify(EVENT), otherSecret);
    expect(verifyResendWebhook(rawBody, headers, SECRET)).toBeNull();
  });

  it('fails closed without a secret, body or signature headers', () => {
    const { rawBody, headers } = signedRequest(JSON.stringify(EVENT));
    expect(verifyResendWebhook(rawBody, headers, undefined)).toBeNull();
    expect(verifyResendWebhook(undefined, headers, SECRET)).toBeNull();
    expect(verifyResendWebhook(rawBody, { 'svix-id': MESSAGE_ID }, SECRET)).toBeNull();
  });
});
