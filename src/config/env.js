import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DIRECT_URL: z.string().min(1, 'DIRECT_URL is required'),

  CLOUDINARY_CLOUD_NAME: z.string().min(1, 'CLOUDINARY_CLOUD_NAME is required'),
  CLOUDINARY_API_KEY: z.string().min(1, 'CLOUDINARY_API_KEY is required'),
  CLOUDINARY_API_SECRET: z.string().min(1, 'CLOUDINARY_API_SECRET is required'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_WEB_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_WEB_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_ANDROID_CLIENT_ID: z.string().optional().default(''),

  CONTACT_SUPPORT_EMAIL: z.string().trim().pipe(z.union([z.literal(''), z.string().email()])).default(''),
  ACCOUNT_DELETION_EMAIL: z.string().trim().pipe(z.union([z.literal(''), z.string().email()])).default(''),
  BREVO_API_KEY: z.string().optional().default(''),
  BREVO_SENDER_EMAIL: z.string().optional().default(''),
  BREVO_SENDER_NAME: z.string().trim().min(1).max(80).optional().default('GiftMimo'),

  CORS_ORIGINS: z.string().optional().default('http://localhost:5173,http://localhost:8081,http://localhost:19006'),
  APP_BASE_URL: z.string().optional().default('http://localhost:5000'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  console.error(`Environment configuration error:\n${details}`);
  process.exit(1);
}

const raw = parsed.data;

const isPlaceholder = (val) =>
  !val ||
  val.startsWith('your-') ||
  val.startsWith('your_') ||
  val.includes('replace-with');

const googleAudiences = Array.from(
  new Set(
    [
      raw.GOOGLE_CLIENT_ID,
      raw.GOOGLE_WEB_CLIENT_ID,
      raw.GOOGLE_ANDROID_CLIENT_ID,
    ]
      .map((id) => id.trim())
      .filter((id) => !isPlaceholder(id))
  )
);

const brevoSenderEmailValid = z.string().email().safeParse(raw.BREVO_SENDER_EMAIL.trim()).success;
const brevoConfigured =
  !isPlaceholder(raw.BREVO_API_KEY.trim()) &&
  !isPlaceholder(raw.BREVO_SENDER_EMAIL.trim()) &&
  brevoSenderEmailValid;

export const env = {
  ...raw,
  ACCOUNT_DELETION_EMAIL: raw.ACCOUNT_DELETION_EMAIL.trim() || 'techshaho786@gmail.com',
  BREVO_API_KEY: raw.BREVO_API_KEY.trim(),
  BREVO_SENDER_EMAIL: raw.BREVO_SENDER_EMAIL.trim(),
  BREVO_SENDER_NAME: raw.BREVO_SENDER_NAME.trim() || 'GiftMimo',
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  corsOrigins: raw.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  googleAudiences,
  isGoogleAuthConfigured: googleAudiences.length > 0,
  isEmailConfigured: brevoConfigured,
};
