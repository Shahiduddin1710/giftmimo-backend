import { z } from 'zod';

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

export const listGiftsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    q: z.string().trim().max(120).optional(),
    familyProfileId: z.string().uuid().optional(),
    occasionId: z.string().uuid().optional(),
    senderId: z.string().uuid().optional(),
    category: z.string().trim().max(60).optional(),
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
    sort: z.enum(['newest', 'oldest', 'title_asc']).default('newest'),
  }),
};

export const giftIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Invalid gift ID'),
  }),
};

export const createGiftSchema = {
  body: z.object({
    title: optionalNullableText(120),
    senderId: optionalNullableUuid(),
    senderName: optionalNullableText(80),
    occasionId: optionalNullableUuid(),
    occasionName: optionalNullableText(80),
    familyProfileId: optionalNullableUuid(),
    category: optionalNullableText(60),
    receivedDate: z.preprocess(
      (v) => (v === undefined || v === null || String(v).trim() === '' ? undefined : v),
      z.coerce.date().optional()
    ),
    notes: optionalNullableText(1000),
  }),
};

export const updateGiftSchema = {
  params: z.object({
    id: z.string().uuid('Invalid gift ID'),
  }),
  body: z.object({
    title: optionalNullableText(120),
    senderId: optionalNullableUuid(),
    senderName: optionalNullableText(80),
    occasionId: optionalNullableUuid(),
    occasionName: optionalNullableText(80),
    familyProfileId: optionalNullableUuid(),
    category: optionalNullableText(60),
    receivedDate: z.preprocess(
      (v) => (v === undefined || v === null || String(v).trim() === '' ? undefined : v),
      z.coerce.date().optional()
    ),
    notes: optionalNullableText(1000),
  }),
};
