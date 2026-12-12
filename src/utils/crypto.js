import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateSixDigitOtp() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashOtp(userId, purpose, otp) {
  return crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`${userId}:${purpose}:${String(otp).trim()}`)
    .digest('hex');
}

export function hashVerificationOtp(userId, otp) {
  return hashOtp(userId, 'email_verification', otp);
}

export function hashPasswordResetOtp(userId, otp) {
  return hashOtp(userId, 'password_reset', otp);
}

export function hashResetAuthorizationToken(token) {
  return crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(`password_reset_auth:${String(token).trim()}`)
    .digest('hex');
}

export function verifyTimingSafeHash(expectedHex, actualHex) {
  const a = Buffer.from(String(expectedHex), 'hex');
  const b = Buffer.from(String(actualHex), 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      type: 'access',
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

export function signVerificationChallengeToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      type: 'email_verification',
    },
    env.JWT_SECRET,
    { expiresIn: '30m' }
  );
}

export function verifyVerificationChallengeToken(token) {
  return jwt.verify(token, env.JWT_SECRET);
}

export function signRefreshJwt({ userId, sessionId, familyId }) {
  return jwt.sign(
    {
      sub: userId,
      sid: sessionId,
      fid: familyId,
      type: 'refresh',
    },
    env.JWT_REFRESH_SECRET,
    { expiresIn: env.JWT_REFRESH_EXPIRES_IN }
  );
}

export function verifyRefreshJwt(token) {
  return jwt.verify(token, env.JWT_REFRESH_SECRET);
}

export function parseDurationMs(durationStr, fallbackMs = 30 * 24 * 60 * 60 * 1000) {
  const match = /^(\d+)([smhd])$/.exec(String(durationStr).trim());
  if (!match) return fallbackMs;
  const value = Number(match[1]);
  const unit = match[2];
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
}
