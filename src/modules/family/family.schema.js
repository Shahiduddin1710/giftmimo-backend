import { z } from 'zod';

export const familyProfileTypeEnum = z.enum(['MYSELF', 'CHILD', 'FAMILY', 'OTHER']);

export const createFamilyProfileSchema = {
  body: z.object({
    name: z.string().trim().min(1, 'Profile name is required').max(60),
    type: familyProfileTypeEnum.default('CHILD'),
  }),
};

export const updateFamilyProfileSchema = {
  params: z.object({
    id: z.string().uuid('Invalid profile ID'),
  }),
  body: z
    .object({
      name: z.string().trim().min(1, 'Profile name cannot be empty').max(60).optional(),
      type: familyProfileTypeEnum.optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const familyProfileIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Invalid profile ID'),
  }),
};
