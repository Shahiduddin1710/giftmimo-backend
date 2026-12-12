import test from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../src/config/env.js';
import app from '../src/app.js';

let server;
let baseUrl;
const nativeFetch = globalThis.fetch;

test.before(async () => {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/api/contact`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function submit(body, origin) {
  const response = await nativeFetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

test('contact endpoint rejects invalid fields before email delivery', async () => {
  const result = await submit({
    name: 'A',
    email: 'not-an-email',
    subject: 'Unknown category',
    message: 'short',
  });
  assert.equal(result.status, 400);
  assert.equal(result.data.success, false);
});

test('contact endpoint rejects honeypot submissions without email delivery', async () => {
  const result = await submit({
    name: 'Website bot',
    email: 'bot@example.com',
    subject: 'General inquiry',
    message: 'This automated message is long enough to pass normal validation.',
    website: 'filled by a bot',
  });
  assert.equal(result.status, 400);
  assert.equal(result.data.success, false);
});

test('contact endpoint rejects an unconfigured website origin', async () => {
  const result = await submit({
    name: 'Test User',
    email: 'test@example.com',
    subject: 'General inquiry',
    message: 'This is a sufficiently long message for validation.',
    website: '',
  }, 'https://not-allowed.example');
  assert.equal(result.status, 403);
});

test('contact endpoint returns CORS preflight headers for allowed origins and omits them for disallowed origins', async () => {
  const allowedOrigin = env.corsOrigins[0] || 'http://localhost:5173';
  const allowedRes = await nativeFetch(baseUrl, {
    method: 'OPTIONS',
    headers: {
      Origin: allowedOrigin,
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  assert.equal(allowedRes.status, 204);
  assert.equal(allowedRes.headers.get('access-control-allow-origin'), allowedOrigin);
  assert.match(allowedRes.headers.get('access-control-allow-methods') || '', /POST/);
  assert.match(allowedRes.headers.get('access-control-allow-headers') || '', /Content-Type/i);

  const blockedRes = await nativeFetch(baseUrl, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://not-allowed.example',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  assert.equal(blockedRes.headers.get('access-control-allow-origin'), null);
});

test('contact endpoint sends a sanitized Brevo message with Reply-To and deduplicates retries', async () => {
  const previousRecipient = env.CONTACT_SUPPORT_EMAIL;
  const originalFetch = globalThis.fetch;
  let brevoCalls = 0;
  let brevoPayload;
  env.CONTACT_SUPPORT_EMAIL = 'support-test@example.com';
  globalThis.fetch = async (url, options) => {
    if (url !== 'https://api.brevo.com/v3/smtp/email') return originalFetch(url, options);
    brevoCalls += 1;
    brevoPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({ messageId: 'contact-test-message' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const body = {
      name: 'Test Sender',
      email: 'sender@example.com',
      subject: 'General inquiry',
      message: 'Please help with <script>alert("test")</script> details.',
      website: '',
    };
    const sent = await submit(body);
    const retry = await submit(body);
    assert.equal(sent.status, 201);
    assert.equal(retry.status, 200);
    assert.equal(brevoCalls, 1);
    assert.deepEqual(brevoPayload.replyTo, { email: body.email, name: body.name });
    assert.deepEqual(brevoPayload.to, [{ email: 'support-test@example.com' }]);
    assert.ok(brevoPayload.htmlContent.includes('&lt;script&gt;'));
    assert.ok(!brevoPayload.htmlContent.includes('<script>'));
  } finally {
    env.CONTACT_SUPPORT_EMAIL = previousRecipient;
    globalThis.fetch = originalFetch;
  }
});
