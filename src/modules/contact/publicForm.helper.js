import { createHash } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { sendBrevoTransactionalEmail } from '../../services/email.service.js';

const RETRY_WINDOW_MS = 10 * 60 * 1000;

export const cleanText = (value) => value.normalize('NFC').trim();

export const singleLineField = (max) =>
  z
    .string()
    .transform(cleanText)
    .pipe(z.string().min(2).max(max).regex(/^[^\p{Cc}\u2028\u2029]+$/u));

export const emailField = () =>
  z.string().transform(cleanText).pipe(z.string().max(254).email());

export const multiLineField = ({ min = 0, max }) =>
  z
    .string()
    .transform((value) => cleanText(value.replace(/\r\n?/g, '\n')))
    .pipe(
      z
        .string()
        .min(min)
        .max(max)
        .refine((value) => !/\p{Cc}/u.test(value.replace(/[\n\t]/g, '')))
    );

function fail(res, status, message) {
  return res.status(status).json({ success: false, error: { message } });
}

export function createPublicEmailFormRouter({
  schema,
  validationErrorMessage,
  rateLimitKey,
  rateLimitMessage = 'Too many requests. Please try again later.',
  getRecipient,
  unavailableLogTag,
  unavailableMessage,
  failureLogTag,
  failureMessage,
  dedupeValues,
  buildEmailPayload,
}) {
  const router = express.Router();
  const submissions = new Map();
  const limiterOptions = {
    windowMs: RETRY_WINDOW_MS,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => fail(res, 429, rateLimitMessage),
  };

  router.post(
    '/',
    (req, res, next) => {
      const origin = req.get('Origin');
      if (origin && !env.corsOrigins.includes(origin)) {
        return fail(res, 403, 'This origin is not allowed.');
      }
      if (!req.is('application/json')) {
        return fail(res, 415, 'Send the form as JSON.');
      }
      return next();
    },
    rateLimit({ ...limiterOptions, limit: 5 }),
    rateLimit({ ...limiterOptions, limit: 60, keyGenerator: () => rateLimitKey }),
    async (req, res) => {
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return fail(res, 400, validationErrorMessage);
      }

      const recipient = getRecipient();
      if (!env.isEmailConfigured || !recipient) {
        console.warn(`[${unavailableLogTag}] Email delivery unavailable:`, {
          emailConfigured: env.isEmailConfigured,
          recipientConfigured: Boolean(recipient),
        });
        return fail(res, 503, unavailableMessage);
      }

      const key = createHash('sha256')
        .update(JSON.stringify(dedupeValues(parsed.data)))
        .digest('hex');

      const now = Date.now();
      for (const [hash, entry] of submissions) {
        if (entry.expiresAt <= now) submissions.delete(hash);
      }

      const existing = submissions.get(key);
      if (existing?.sent) return res.json({ success: true });
      if (existing) {
        return fail(res, 409, 'This request is already being sent. Please wait a moment.');
      }

      const entry = { expiresAt: now + RETRY_WINDOW_MS, sent: false };
      submissions.set(key, entry);

      try {
        const result = await sendBrevoTransactionalEmail({
          to: recipient,
          replyTo: { email: parsed.data.email, name: parsed.data.name },
          ...buildEmailPayload(parsed.data),
        });

        if (!result.sent) {
          console.error(`[${failureLogTag}] Failed to deliver email via Brevo:`, {
            reason: result.reason || 'UNKNOWN',
            statusCode: result.statusCode ?? null,
            errorCode: result.errorCode ?? null,
          });
          return fail(res, 502, failureMessage);
        }

        entry.sent = true;
        entry.expiresAt = Date.now() + RETRY_WINDOW_MS;
        return res.status(201).json({ success: true });
      } catch (err) {
        console.error(`[${failureLogTag}] Unexpected error while sending email:`, {
          name: err instanceof Error ? err.name : 'UnknownError',
          message: err instanceof Error ? err.message : 'Unexpected failure',
        });
        return fail(res, 502, failureMessage);
      } finally {
        if (!entry.sent) submissions.delete(key);
      }
    }
  );

  return router;
}
