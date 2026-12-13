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
      baseUrl = `http://127.0.0.1:${server.address().port}/api/account-deletion-request`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function submit(body, origin, ip) {
  const response = await nativeFetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(origin ? { Origin: origin } : {}),
      ...(ip ? { 'X-Forwarded-For': ip } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}

test('deletion request endpoint requires confirmation, valid name, and valid email', async () => {
  const unconfirmed = await submit({
    name: 'Test User',
    email: 'user@example.com',
    reason: '',
    confirmed: false,
  });
  assert.equal(unconfirmed.status, 400);
  assert.equal(unconfirmed.data.success, false);

  const invalidEmail = await submit({
    name: 'A',
    email: 'not-an-email',
    confirmed: true,
  });
  assert.equal(invalidEmail.status, 400);
  assert.equal(invalidEmail.data.success, false);
});

test('deletion request endpoint rejects honeypot and disallowed origins', async () => {
  const honeypot = await submit({
    name: 'Website bot',
    email: 'bot@example.com',
    reason: 'Automated request',
    confirmed: true,
    website: 'http://spam.example',
  });
  assert.equal(honeypot.status, 400);

  const disallowedOrigin = await submit(
    {
      name: 'Test User',
      email: 'user@example.com',
      confirmed: true,
      website: '',
    },
    'https://not-allowed.example'
  );
  assert.equal(disallowedOrigin.status, 403);
});

test('deletion request endpoint sends sanitized Brevo email to configured deletion inbox without deleting DB users', async () => {
  const previousRecipient = env.ACCOUNT_DELETION_EMAIL;
  const originalFetch = globalThis.fetch;
  let brevoCalls = 0;
  let brevoPayload;
  env.ACCOUNT_DELETION_EMAIL = 'techshaho786@gmail.com';

  globalThis.fetch = async (url, options) => {
    if (url !== 'https://api.brevo.com/v3/smtp/email') return originalFetch(url, options);
    brevoCalls += 1;
    brevoPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({ messageId: 'deletion-req-123' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const body = {
      name: 'Priya Sharma',
      email: 'priya@example.com',
      reason: 'No longer using app <script>alert(1)</script>',
      confirmed: true,
      website: '',
    };
    const sent = await submit(body);
    const retry = await submit(body);
    assert.equal(sent.status, 201);
    assert.equal(retry.status, 200);
    assert.equal(brevoCalls, 1);
    assert.deepEqual(brevoPayload.to, [{ email: 'techshaho786@gmail.com' }]);
    assert.deepEqual(brevoPayload.replyTo, { email: 'priya@example.com', name: 'Priya Sharma' });
    assert.ok(brevoPayload.htmlContent.includes('&lt;script&gt;'));
    assert.ok(!brevoPayload.htmlContent.includes('<script>'));
    assert.ok(brevoPayload.textContent.includes('verify account ownership'));
  } finally {
    env.ACCOUNT_DELETION_EMAIL = previousRecipient;
    globalThis.fetch = originalFetch;
  }
});

test('deletion request endpoint returns error when Brevo delivery fails', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (url !== 'https://api.brevo.com/v3/smtp/email') return originalFetch(url, options);
    return new Response(JSON.stringify({ code: 'invalid_parameter', message: 'Bad request' }), {
      status: 400,
    });
  };

  try {
    const res = await submit(
      {
        name: 'Failure Case',
        email: 'fail@example.com',
        confirmed: true,
        website: '',
      },
      undefined,
      '198.51.100.42'
    );
    assert.equal(res.status, 502);
    assert.equal(res.data.success, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
