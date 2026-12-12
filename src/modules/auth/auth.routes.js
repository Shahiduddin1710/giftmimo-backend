import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validate } from '../../middleware/validate.js';
import * as authController from './auth.controller.js';
import {
  changeVerificationEmailSchema,
  forgotPasswordSchema,
  googleAuthSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  verifyResetOtpSchema,
} from './auth.schema.js';

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please try again in a few minutes.',
    },
  },
});

function createOtpRateLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many verification code requests. Please try again later.',
      },
    },
  });
}

const emailOtpRateLimiter = createOtpRateLimiter();
const passwordResetOtpRateLimiter = createOtpRateLimiter();

const router = Router();

router.post('/register', authRateLimiter, validate(registerSchema), authController.register);
router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
router.post('/google', authRateLimiter, validate(googleAuthSchema), authController.googleAuth);
router.post('/refresh', authRateLimiter, validate(refreshSchema), authController.refresh);
router.post('/logout', validate(logoutSchema), authController.logout);
router.post(
  '/resend-verification',
  emailOtpRateLimiter,
  validate(resendVerificationSchema),
  authController.resendVerification
);
router.post(
  '/change-verification-email',
  emailOtpRateLimiter,
  validate(changeVerificationEmailSchema),
  authController.changeVerificationEmail
);
router.post('/verify-email', emailOtpRateLimiter, validate(verifyEmailSchema), authController.verifyEmail);
router.post('/forgot-password', passwordResetOtpRateLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/verify-reset-otp', passwordResetOtpRateLimiter, validate(verifyResetOtpSchema), authController.verifyResetOtp);
router.post('/reset-password', authRateLimiter, validate(resetPasswordSchema), authController.resetPassword);

export default router;
