import { z } from 'zod';
import { env } from '../../config/env.js';
import { buildContactEmail } from '../../services/email.templates.js';
import {
  createPublicEmailFormRouter,
  emailField,
  multiLineField,
  singleLineField,
} from './publicForm.helper.js';

const contactFormSchema = z.strictObject({
  name: singleLineField(100),
  email: emailField(),
  subject: z.enum([
    'General inquiry',
    'Technical support',
    'Account-related issue',
    'Privacy and data request',
    'Feature suggestion',
    'Other',
  ]),
  message: multiLineField({ min: 10, max: 4000 }),
  website: z.literal('').optional(),
});

const router = createPublicEmailFormRouter({
  schema: contactFormSchema,
  validationErrorMessage: 'Check your name, email address, subject and message.',
  rateLimitKey: 'contact',
  rateLimitMessage: 'Too many messages. Please try again later.',
  getRecipient: () => env.CONTACT_SUPPORT_EMAIL,
  unavailableLogTag: 'Contact',
  unavailableMessage: 'Support email is temporarily unavailable. Please try again later.',
  failureLogTag: 'Contact',
  failureMessage: 'We could not confirm your message was sent. Please try again shortly.',
  dedupeValues: ({ name, email, subject, message }) => [
    name,
    email.toLowerCase(),
    subject,
    message,
  ],
  buildEmailPayload: ({ name, email, subject, message }) =>
    buildContactEmail({ name, email, subject, message }),
});

export default router;
