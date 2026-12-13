import test from 'node:test';
import assert from 'node:assert/strict';
import { sendBrevoTransactionalEmail } from '../src/services/email.service.js';
import {
  buildAccountDeletionRequestEmail,
  buildPasswordChangedEmail,
  buildPasswordResetEmail,
  buildSecurityNotificationEmail,
  buildVerificationEmail,
  buildWelcomeEmail,
} from '../src/services/email.templates.js';

const activeConfig = {
  isEmailConfigured: true,
  BREVO_API_KEY: 'test-brevo-key-value',
  BREVO_SENDER_EMAIL: 'no-reply@giftmimo.app',
  BREVO_SENDER_NAME: 'GiftMimo',
};

test('Email templates include GiftMimo logo, 6-digit OTP, text alternatives, and HTML escaping', () => {
  const verify = buildVerificationEmail({
    fullName: 'Shahid <Shaikh>',
    otp: '482913',
  });
  assert.equal(verify.subject, 'Your GiftMimo verification code');
  assert.ok(verify.html.includes('Shahid &lt;Shaikh&gt;'));
  assert.ok(verify.html.includes('giftmimo-logo.png'));
  assert.ok(!verify.html.includes('>G</span>'));
  assert.ok(verify.html.includes('482913'));
  assert.ok(verify.html.includes('10 minutes'));
  assert.ok(!verify.html.includes('verify-email?token='));
  assert.ok(verify.text.includes('482913'));
  assert.ok(verify.text.includes('Team GiftMimo'));

  const welcome = buildWelcomeEmail({ fullName: 'Priya' });
  assert.match(welcome.subject, /Welcome to GiftMimo/i);
  assert.ok(welcome.text.includes('Every gift, a memory'));

  const reset = buildPasswordResetEmail({
    fullName: 'Priya',
    otp: '749205',
  });
  assert.equal(reset.subject, 'Your GiftMimo password reset code');
  assert.ok(reset.html.includes('749205'));
  assert.ok(reset.html.includes('10 minutes'));
  assert.ok(reset.html.toLowerCase().includes('do not share'));
  assert.ok(!reset.html.includes('giftmimo://'));
  assert.ok(!reset.html.includes('Open password reset'));
  assert.ok(!reset.html.includes('<a '));
  assert.ok(reset.text.includes('749205'));
  assert.ok(reset.text.includes('10 minutes'));
  assert.ok(reset.text.toLowerCase().includes('do not share'));
  assert.ok(!reset.text.includes('giftmimo://'));

  const pwChanged = buildPasswordChangedEmail({
    fullName: 'Priya',
    changedAt: new Date('2026-12-09T12:00:00Z'),
  });
  assert.match(pwChanged.subject, /password was changed/i);
  assert.ok(pwChanged.text.includes('2026'));

  const sec = buildSecurityNotificationEmail({
    fullName: 'Priya',
    headline: 'Suspicious session activity detected',
    summary: 'Previous session signed out.',
    actionHint: 'Log in again.',
  });
  assert.match(sec.subject, /security notice/i);
  assert.ok(sec.html.includes('Suspicious session activity detected'));

  const delReq = buildAccountDeletionRequestEmail({
    name: 'Asha <Nair>',
    email: 'asha@example.com',
    reason: 'Switching devices & <notes>',
    requestedAt: new Date('2026-12-13T12:00:00Z'),
  });
  assert.equal(delReq.subject, 'GiftMimo website | Account and data deletion request');
  assert.ok(delReq.html.includes('Asha &lt;Nair&gt;'));
  assert.ok(delReq.html.includes('Switching devices &amp; &lt;notes&gt;'));
  assert.ok(delReq.html.includes('asha@example.com'));
  assert.ok(delReq.text.includes('verify account ownership'));
});

test('sendBrevoTransactionalEmail reports unconfigured without making network call', async () => {
  let called = false;
  const result = await sendBrevoTransactionalEmail(
    { to: 'a@example.com', subject: 'Hi', html: '<p>Hi</p>', text: 'Hi' },
    {
      config: { ...activeConfig, isEmailConfigured: false },
      fetchImpl: async () => {
        called = true;
        return new Response('{}', { status: 201 });
      },
    }
  );
  assert.equal(called, false);
  assert.deepEqual(result, { sent: false, reason: 'EMAIL_NOT_CONFIGURED' });
});

test('sendBrevoTransactionalEmail sends expected Brevo payload and returns messageId on 201', async () => {
  let capturedUrl;
  let capturedInit;

  const result = await sendBrevoTransactionalEmail(
    {
      to: 'shahid.shaikh@example.com',
      toName: 'Shahid Shaikh',
      subject: 'Your GiftMimo verification code',
      html: '<p>482913</p>',
      text: '482913',
      replyTo: { email: 'reply@example.com', name: 'Reply User' },
    },
    {
      config: activeConfig,
      fetchImpl: async (url, init) => {
        capturedUrl = url;
        capturedInit = init;
        return new Response(JSON.stringify({ messageId: '<msg-123@brevo>' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    }
  );

  assert.equal(capturedUrl, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(capturedInit.method, 'POST');
  assert.equal(capturedInit.headers['api-key'], 'test-brevo-key-value');
  const body = JSON.parse(capturedInit.body);
  assert.deepEqual(body.sender, { name: 'GiftMimo', email: 'no-reply@giftmimo.app' });
  assert.deepEqual(body.to, [{ email: 'shahid.shaikh@example.com', name: 'Shahid Shaikh' }]);
  assert.deepEqual(body.replyTo, { email: 'reply@example.com', name: 'Reply User' });
  assert.equal(result.sent, true);
  assert.equal(result.messageId, '<msg-123@brevo>');
});

test('sendBrevoTransactionalEmail handles 429 rate limits, API errors, network failures, and timeouts', async () => {
  const rateLimited = await sendBrevoTransactionalEmail(
    { to: 'a@example.com', subject: 'Test', html: '<p>x</p>', text: 'x' },
    {
      config: activeConfig,
      fetchImpl: async () =>
        new Response(JSON.stringify({ message: 'Too many requests' }), {
          status: 429,
          headers: { 'retry-after': '60' },
        }),
    }
  );
  assert.equal(rateLimited.sent, false);
  assert.equal(rateLimited.reason, 'BREVO_RATE_LIMITED');
  assert.equal(rateLimited.retryAfter, '60');

  const apiError = await sendBrevoTransactionalEmail(
    { to: 'a@example.com', subject: 'Test', html: '<p>x</p>', text: 'x' },
    {
      config: activeConfig,
      fetchImpl: async () =>
        new Response(JSON.stringify({ code: 'unauthorized', message: 'Invalid key' }), {
          status: 401,
        }),
    }
  );
  assert.equal(apiError.sent, false);
  assert.equal(apiError.reason, 'BREVO_API_ERROR');
  assert.equal(apiError.statusCode, 401);

  const networkError = await sendBrevoTransactionalEmail(
    { to: 'a@example.com', subject: 'Test', html: '<p>x</p>', text: 'x' },
    {
      config: activeConfig,
      fetchImpl: async () => {
        throw new Error('ECONNRESET');
      },
    }
  );
  assert.equal(networkError.sent, false);
  assert.equal(networkError.reason, 'BREVO_NETWORK_ERROR');

  const timeoutError = await sendBrevoTransactionalEmail(
    { to: 'a@example.com', subject: 'Test', html: '<p>x</p>', text: 'x' },
    {
      config: activeConfig,
      timeoutMs: 20,
      fetchImpl: (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }),
    }
  );
  assert.equal(timeoutError.sent, false);
  assert.equal(timeoutError.reason, 'BREVO_TIMEOUT');
});
