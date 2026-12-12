import { z } from 'zod';

export const registerSchema = {
  body: z.object({
    fullName: z.string().trim().min(1, 'Full name is required').max(100),
    email: z.string().trim().email('Valid email address is required').max(255).toLowerCase(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password is too long'),
  }),
};

export const loginSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email address is required').max(255).toLowerCase(),
    password: z.string().min(1, 'Password is required').max(128),
  }),
};

export const googleAuthSchema = {
  body: z.object({
    idToken: z.string().min(10, 'Google ID token is required'),
  }),
};

export const refreshSchema = {
  body: z.object({
    refreshToken: z.string().min(10, 'Refresh token is required'),
  }),
};

export const logoutSchema = {
  body: z.object({
    refreshToken: z.string().min(10).optional(),
  }),
};

export const verifyEmailSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email address is required').max(255).toLowerCase(),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Please enter the 6-digit verification code'),
  }),
};

export const resendVerificationSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email address is required').max(255).toLowerCase(),
  }),
};

export const changeVerificationEmailSchema = {
  body: z.object({
    verificationToken: z.string().min(10, 'Verification session token is required'),
    newEmail: z.string().trim().email('Valid email address is required').max(255).toLowerCase(),
  }),
};

export const forgotPasswordSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email address is required').max(255).toLowerCase(),
  }),
};

export const verifyResetOtpSchema = {
  body: z.object({
    email: z.string().trim().email('Valid email address is required').max(255).toLowerCase(),
    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Please enter the 6-digit verification code'),
  }),
};

export const resetPasswordSchema = {
  body: z.object({
    resetToken: z.string().trim().min(32, 'Reset authorization is required').max(256),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password is too long'),
  }),
};
