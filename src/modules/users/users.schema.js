import { z } from 'zod';

export const updateProfileSchema = {
  body: z
    .object({
      fullName: z.string().trim().min(1, 'Name cannot be empty').max(100).optional(),
      onboardingCompleted: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters')
      .max(128, 'Password is too long'),
  }),
};
