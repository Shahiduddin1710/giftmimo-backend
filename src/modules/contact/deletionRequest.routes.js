import { z } from 'zod';
import { env } from '../../config/env.js';
import { buildAccountDeletionRequestEmail } from '../../services/email.templates.js';
import {
  createPublicEmailFormRouter,
  emailField,
  multiLineField,
  singleLineField,
} from './publicForm.helper.js';

const deletionRequestSchema = z.strictObject({
  name: singleLineField(100),
  email: emailField(),
  reason: multiLineField({ min: 0, max: 2000 }).optional().default(''),
  confirmed: z.literal(true),
  website: z.literal('').optional(),
});

const router = createPublicEmailFormRouter({
  schema: deletionRequestSchema,
  validationErrorMessage:
    'Enter your full name, registered email address, and confirm the deletion request.',
  rateLimitKey: 'account-deletion-request',
  rateLimitMessage: 'Too many deletion requests. Please try again later.',
  getRecipient: () => env.ACCOUNT_DELETION_EMAIL,
  unavailableLogTag: 'AccountDeletionRequest',
  unavailableMessage:
    'Account deletion request email is temporarily unavailable. Please try again later.',
  failureLogTag: 'AccountDeletionRequest',
  failureMessage:
    'We could not confirm your deletion request was sent. Please try again shortly.',
  dedupeValues: ({ name, email, reason }) => [name, email.toLowerCase(), reason],
  buildEmailPayload: ({ name, email, reason }) =>
    buildAccountDeletionRequestEmail({ name, email, reason }),
});

export default router;
