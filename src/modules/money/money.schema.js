import { z } from 'zod';

const MAX_PAISE = 1_000_000_000; // ₹1,00,00,000 upper safety limit within int4 range

const emptyToNull = (val) => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  const trimmed = String(val).trim();
  return trimmed.length === 0 ? null : trimmed;
};

const optionalNullableText = (maxLen) =>
  z.preprocess(emptyToNull, z.string().max(maxLen).nullable().optional());

const optionalNullableUuid = () =>
  z.preprocess(emptyToNull, z.string().uuid('Invalid identifier').nullable().optional());

export function parseRupeesInputToPaise(raw) {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).replace(/[₹,\s]/g, '').trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }
  const [wholePart, fracPart = ''] = cleaned.split('.');
  const paise = Number(wholePart) * 100 + Number(fracPart.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise <= 0 || paise > MAX_PAISE) {
    return null;
  }
  return paise;
}

const dateOnlyStart = (val) => {
  if (val === undefined || val === null || String(val).trim() === '') return undefined;
  const raw = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T00:00:00.000Z`);
  }
  return val;
};

const dateOnlyEnd = (val) => {
  if (val === undefined || val === null || String(val).trim() === '') return undefined;
  const raw = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T23:59:59.999Z`);
  }
  return val;
};

const filterQueryShape = {
  q: z.string().trim().max(120).optional(),
  familyProfileId: z.string().trim().max(64).optional(),
  occasionId: z.string().uuid('Invalid occasion ID').optional(),
  senderName: z.string().trim().max(80).optional(),
  fromDate: z.preprocess(dateOnlyStart, z.coerce.date().optional()),
  toDate: z.preprocess(dateOnlyEnd, z.coerce.date().optional()),
};

export const listMoneySchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    ...filterQueryShape,
    sort: z.enum(['newest', 'oldest', 'amount_desc', 'amount_asc']).default('newest'),
  }),
};

export const summaryMoneySchema = {
  query: z.object(filterQueryShape),
};

export const moneyIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Invalid money record ID'),
  }),
};

function normalizeAmountFields(val, ctx) {
  let resolvedPaise = val.amountPaise;

  if (resolvedPaise === undefined && val.amount !== undefined) {
    const parsed = parseRupeesInputToPaise(val.amount);
    if (parsed === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount'],
        message: 'Enter a valid amount greater than ₹0 (up to 2 decimal places)',
      });
      return z.NEVER;
    }
    resolvedPaise = parsed;
  }

  return resolvedPaise;
}

const baseAmountPaise = z
  .number()
  .int('Amount in paise must be an integer')
  .min(1, 'Amount must be greater than ₹0')
  .max(MAX_PAISE, 'Amount exceeds maximum allowed limit');

export const createMoneySchema = {
  body: z
    .object({
      amountPaise: baseAmountPaise.optional(),
      amount: z.union([z.string(), z.number()]).optional(),
      senderName: z.preprocess(
        (v) => (v === undefined || v === null ? '' : String(v).trim()),
        z.string().min(1, 'Sender name is required').max(80, 'Sender name is too long')
      ),
      relationship: optionalNullableText(60),
      familyProfileId: optionalNullableUuid(),
      recipientName: optionalNullableText(60),
      occasionId: optionalNullableUuid(),
      occasionName: optionalNullableText(80),
      receivedDate: z.preprocess(
        (v) => (v === undefined || v === null || String(v).trim() === '' ? undefined : v),
        z.coerce.date().optional()
      ),
      notes: optionalNullableText(1000),
    })
    .superRefine((val, ctx) => {
      if (val.amountPaise === undefined && val.amount === undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['amountPaise'],
          message: 'Amount is required',
        });
        return;
      }
      const paise = normalizeAmountFields(val, ctx);
      if (paise !== undefined) {
        val.amountPaise = paise;
      }
    }),
};

export const updateMoneySchema = {
  params: z.object({
    id: z.string().uuid('Invalid money record ID'),
  }),
  body: z
    .object({
      amountPaise: baseAmountPaise.optional(),
      amount: z.union([z.string(), z.number()]).optional(),
      senderName: z.preprocess(
        (v) => (v === undefined ? undefined : String(v ?? '').trim()),
        z.string().min(1, 'Sender name cannot be empty').max(80, 'Sender name is too long').optional()
      ),
      relationship: optionalNullableText(60),
      familyProfileId: optionalNullableUuid(),
      recipientName: optionalNullableText(60),
      occasionId: optionalNullableUuid(),
      occasionName: optionalNullableText(80),
      receivedDate: z.preprocess(
        (v) => (v === undefined || v === null || String(v).trim() === '' ? undefined : v),
        z.coerce.date().optional()
      ),
      notes: optionalNullableText(1000),
    })
    .superRefine((val, ctx) => {
      if (val.amountPaise === undefined && val.amount !== undefined) {
        const paise = normalizeAmountFields(val, ctx);
        if (paise !== undefined) {
          val.amountPaise = paise;
        }
      }
    }),
};
