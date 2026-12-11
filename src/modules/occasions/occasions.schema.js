import { z } from 'zod';

export const listOccasionsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(100),
    q: z.string().trim().max(120).optional(),
    familyProfileId: z.string().uuid().optional(),
    hasGifts: z.enum(['true', 'false']).optional(),
    hasMoney: z.enum(['true', 'false']).optional(),
    fromDate: z.coerce.date().optional(),
    toDate: z.coerce.date().optional(),
    sort: z
      .enum(['newest', 'oldest', 'name_asc', 'most_gifts', 'highest_money'])
      .default('newest'),
  }),
};

export const createOccasionSchema = {
  body: z.object({
    name: z.string().trim().min(1, 'Occasion name is required').max(80),
    date: z.coerce.date().optional().nullable(),
    icon: z.string().trim().max(40).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  }),
};

export const updateOccasionSchema = {
  params: z.object({
    id: z.string().uuid('Invalid occasion ID'),
  }),
  body: z
    .object({
      name: z.string().trim().min(1, 'Occasion name cannot be empty').max(80).optional(),
      date: z.coerce.date().optional().nullable(),
      icon: z.string().trim().max(40).optional().nullable(),
      notes: z.string().trim().max(500).optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const occasionIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Invalid occasion ID'),
  }),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
};
