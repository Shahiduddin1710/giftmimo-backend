import { z } from 'zod';

export const listSendersSchema = {
  query: z.object({
    q: z.string().trim().max(100).optional(),
  }),
};

export const createSenderSchema = {
  body: z.object({
    name: z.string().trim().min(1, 'Sender name is required').max(80),
    relationship: z.string().trim().max(60).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  }),
};

export const updateSenderSchema = {
  params: z.object({
    id: z.string().uuid('Invalid sender ID'),
  }),
  body: z
    .object({
      name: z.string().trim().min(1, 'Sender name cannot be empty').max(80).optional(),
      relationship: z.string().trim().max(60).optional().nullable(),
      notes: z.string().trim().max(500).optional().nullable(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const senderDetailSchema = {
  params: z.object({
    id: z.string().uuid('Invalid sender ID'),
  }),
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
};
