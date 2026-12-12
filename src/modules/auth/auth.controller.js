import { sendSuccess } from '../../utils/response.js';
import * as authService from './auth.service.js';

function getRequestMeta(req) {
  return {
    userAgent: req.headers['user-agent'],
    ipAddress: req.ip,
  };
}

export async function register(req, res) {
  const result = await authService.registerUser(req.body);
  return sendSuccess(res, result, 201, 'Verification code sent');
}

export async function login(req, res) {
  const result = await authService.loginUser(req.body, getRequestMeta(req));
  return sendSuccess(res, result);
}

export async function googleAuth(req, res) {
  const result = await authService.authenticateWithGoogle(req.body, getRequestMeta(req));
  return sendSuccess(res, result);
}

export async function refresh(req, res) {
  const result = await authService.refreshSession(req.body, getRequestMeta(req));
  return sendSuccess(res, result);
}

export async function logout(req, res) {
  await authService.logoutSession(req.body || {});
  return sendSuccess(res, { loggedOut: true });
}

export async function resendVerification(req, res) {
  const result = await authService.resendEmailVerification(req.body);
  return sendSuccess(res, result);
}

export async function changeVerificationEmail(req, res) {
  const result = await authService.changePendingVerificationEmail(req.body);
  return sendSuccess(res, result);
}

export async function verifyEmail(req, res) {
  const result = await authService.verifyEmailOtp(req.body, getRequestMeta(req));
  return sendSuccess(res, result, 200, 'Email verified');
}

export async function forgotPassword(req, res) {
  const result = await authService.requestPasswordReset(req.body);
  return sendSuccess(
    res,
    result,
    200,
    'If an account exists for that email, a 6-digit verification code has been sent.'
  );
}

export async function verifyResetOtp(req, res) {
  const result = await authService.verifyPasswordResetOtp(req.body);
  return sendSuccess(res, result, 200, 'Verification code confirmed');
}

export async function resetPassword(req, res) {
  await authService.resetPassword(req.body);
  return sendSuccess(res, { reset: true }, 200, 'Password updated successfully');
}
