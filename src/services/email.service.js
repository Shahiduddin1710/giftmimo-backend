import { env } from '../config/env.js';
import {
  buildPasswordChangedEmail,
  buildPasswordResetEmail,
  buildSecurityNotificationEmail,
  buildVerificationEmail,
  buildWelcomeEmail,
} from './email.templates.js';

const BREVO_API_ENDPOINT = 'https://api.brevo.com/v3/smtp/email';
const DEFAULT_TIMEOUT_MS = 10_000;

export async function sendBrevoTransactionalEmail(
  { to, toName, subject, html, text, replyTo },
  { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS, config = env } = {}
) {
  if (!config.isEmailConfigured) {
    return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetchImpl(BREVO_API_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'api-key': config.BREVO_API_KEY,
      },
      body: JSON.stringify({
        sender: {
          name: config.BREVO_SENDER_NAME,
          email: config.BREVO_SENDER_EMAIL,
        },
        to: [
          {
            email: to,
            ...(toName ? { name: toName } : {}),
          },
        ],
        ...(replyTo ? { replyTo } : {}),
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    console.warn('[EmailService] Brevo request failed:', isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR');
    return {
      sent: false,
      reason: isTimeout ? 'BREVO_TIMEOUT' : 'BREVO_NETWORK_ERROR',
    };
  } finally {
    clearTimeout(timeoutId);
  }

  if (response.status === 429) {
    const retryAfter = response.headers?.get?.('retry-after') || null;
    console.warn('[EmailService] Brevo rate limit reached (429)');
    return {
      sent: false,
      reason: 'BREVO_RATE_LIMITED',
      statusCode: 429,
      retryAfter,
    };
  }

  if (!response.ok) {
    let errorCode = null;
    try {
      const errBody = await response.json();
      errorCode = errBody?.code || null;
    } catch {
      // Ignore unparseable error payloads
    }
    console.warn(
      `[EmailService] Brevo API returned status ${response.status}${errorCode ? ` (${errorCode})` : ''}`
    );
    return {
      sent: false,
      reason: 'BREVO_API_ERROR',
      statusCode: response.status,
      ...(errorCode ? { errorCode } : {}),
    };
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Some HTTP proxies may return empty 202/201 bodies; 2xx without messageId still succeeded
  }

  return {
    sent: true,
    messageId: data?.messageId || null,
  };
}

export async function sendVerificationEmail({ to, fullName, otp }, opts) {
  const template = buildVerificationEmail({ fullName, otp });
  return sendBrevoTransactionalEmail(
    { to, toName: fullName, ...template },
    opts
  );
}

export async function sendWelcomeEmail({ to, fullName }, opts) {
  const template = buildWelcomeEmail({ fullName });
  return sendBrevoTransactionalEmail(
    { to, toName: fullName, ...template },
    opts
  );
}

export async function sendPasswordResetEmail({ to, fullName, token }, opts) {
  const resetUrl = `giftmimo://reset-password?token=${encodeURIComponent(token)}`;
  const template = buildPasswordResetEmail({ fullName, resetUrl, token });
  return sendBrevoTransactionalEmail(
    { to, toName: fullName, ...template },
    opts
  );
}

export async function sendPasswordChangedEmail({ to, fullName, changedAt }, opts) {
  const template = buildPasswordChangedEmail({ fullName, changedAt });
  return sendBrevoTransactionalEmail(
    { to, toName: fullName, ...template },
    opts
  );
}

export async function sendSecurityNotificationEmail(
  { to, fullName, headline, summary, actionHint, occurredAt },
  opts
) {
  const template = buildSecurityNotificationEmail({
    fullName,
    headline,
    summary,
    actionHint,
    occurredAt,
  });
  return sendBrevoTransactionalEmail(
    { to, toName: fullName, ...template },
    opts
  );
}
