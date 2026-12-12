import { createHash } from 'node:crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { sendBrevoTransactionalEmail } from '../../services/email.service.js';
import { buildContactEmail } from '../../services/email.templates.js';

const router = express.Router();
const retryWindow = 10 * 60 * 1000;
const submissions = new Map();
const fail = (res, status, message) => res.status(status).json({ success: false, error: { message } });
const limited = (req, res) => fail(res, 429, 'Too many messages. Please try again later.');
const limiterOptions = { windowMs: retryWindow, standardHeaders: true, legacyHeaders: false, handler: limited };

const clean = (value) => value.normalize('NFC').trim();
const singleLine = (max) => z.string().transform(clean)
  .pipe(z.string().min(2).max(max).regex(/^[^\p{Cc}\u2028\u2029]+$/u));

const form = z.strictObject({
  name: singleLine(100),
  email: z.string().transform(clean).pipe(z.string().max(254).email()),
  subject: z.enum(['General inquiry', 'Technical support', 'Account-related issue',
    'Privacy and data request', 'Feature suggestion', 'Other']),
  message: z.string().transform((value) => clean(value.replace(/\r\n?/g, '\n')))
    .pipe(z.string().min(10).max(4000).refine((value) => !/\p{Cc}/u.test(value.replace(/[\n\t]/g, '')))),
  website: z.literal('').optional(),
});

router.post('/',
  (req, res, next) => {
    const origin = req.get('Origin');
    if (origin && !env.corsOrigins.includes(origin)) return fail(res, 403, 'This origin is not allowed.');
    if (!req.is('application/json')) return fail(res, 415, 'Send the form as JSON.');
    return next();
  },
  rateLimit({ ...limiterOptions, limit: 5 }),
  rateLimit({ ...limiterOptions, limit: 60, keyGenerator: () => 'contact' }),
  async (req, res) => {
    const parsed = form.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'Check your name, email address, subject and message.');
    if (!env.isEmailConfigured || !env.CONTACT_SUPPORT_EMAIL) {
      console.warn('[Contact] Support email delivery unavailable:', {
        emailConfigured: env.isEmailConfigured,
        supportEmailConfigured: Boolean(env.CONTACT_SUPPORT_EMAIL),
      });
      return fail(res, 503, 'Support email is temporarily unavailable. Please try again later.');
    }

    const { name, email, subject, message } = parsed.data;
    const key = createHash('sha256').update(JSON.stringify([name, email.toLowerCase(), subject, message])).digest('hex');
    for (const [hash, entry] of submissions) {
      if (entry.expiresAt <= Date.now()) submissions.delete(hash);
    }

    const existing = submissions.get(key);
    if (existing?.sent) return res.json({ success: true });
    if (existing) return fail(res, 409, 'This message is already being sent. Please wait a moment.');

    const entry = { expiresAt: Date.now() + retryWindow, sent: false };
    submissions.set(key, entry);
    try {
      const result = await sendBrevoTransactionalEmail({
        to: env.CONTACT_SUPPORT_EMAIL,
        replyTo: { email, name },
        ...buildContactEmail({ name, email, subject, message }),
      });
      if (!result.sent) {
        console.error('[Contact] Failed to deliver contact inquiry via Brevo:', {
          reason: result.reason || 'UNKNOWN',
          statusCode: result.statusCode ?? null,
          errorCode: result.errorCode ?? null,
        });
        return fail(res, 502, 'We could not confirm your message was sent. Please try again shortly.');
      }
      entry.sent = true;
      entry.expiresAt = Date.now() + retryWindow;
      return res.status(201).json({ success: true });
    } catch (err) {
      console.error('[Contact] Unexpected error while sending contact inquiry:', {
        name: err instanceof Error ? err.name : 'UnknownError',
        message: err instanceof Error ? err.message : 'Unexpected failure',
      });
      return fail(res, 502, 'We could not confirm your message was sent. Please try again shortly.');
    } finally {
      if (!entry.sent) submissions.delete(key);
    }
  },
);

export default router;
