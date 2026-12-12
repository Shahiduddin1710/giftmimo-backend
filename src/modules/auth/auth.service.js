import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import {
  generateRandomToken,
  generateSixDigitOtp,
  hashOtp,
  hashResetAuthorizationToken,
  hashToken,
  parseDurationMs,
  signAccessToken,
  signRefreshJwt,
  signVerificationChallengeToken,
  verifyRefreshJwt,
  verifyTimingSafeHash,
  verifyVerificationChallengeToken,
} from '../../utils/crypto.js';
import {
  sendPasswordChangedEmail,
  sendPasswordResetEmail,
  sendSecurityNotificationEmail,
  sendVerificationEmail,
  sendWelcomeEmail,
} from '../../services/email.service.js';
import { getSignedAvatarUrl } from '../../services/image.service.js';

const BCRYPT_ROUNDS = 12;
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const RESET_AUTH_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;

const nonPasswordResetCooldowns = new Map();

function enforceNonEnumeratingResetCooldown(email, nowMs) {
  if (nonPasswordResetCooldowns.size > 1000) {
    for (const [key, ts] of nonPasswordResetCooldowns.entries()) {
      if (nowMs - ts >= OTP_RESEND_COOLDOWN_MS) {
        nonPasswordResetCooldowns.delete(key);
      }
    }
  }

  const key = hashToken(email);
  const lastMs = nonPasswordResetCooldowns.get(key);
  if (lastMs !== undefined) {
    const elapsedMs = nowMs - lastMs;
    if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
      throw new AppError(
        `Please wait ${retryAfterSeconds}s before requesting a new code.`,
        429,
        'OTP_COOLDOWN',
        { retryAfterSeconds }
      );
    }
  }
  nonPasswordResetCooldowns.set(key, nowMs);
}

async function verifyActiveOtpRecord({ delegate, userId, purpose, otp }) {
  const record = await delegate.findFirst({
    where: {
      userId,
      usedAt: null,
      invalidatedAt: null,
    },
    orderBy: { createdAt: 'desc' },
  });

  if (!record) {
    throw new AppError(
      'Invalid or expired verification code. Please request a new code.',
      400,
      'OTP_INVALID_OR_EXPIRED'
    );
  }

  const now = new Date();
  if (record.expiresAt <= now) {
    await delegate.update({
      where: { id: record.id },
      data: { invalidatedAt: now },
    });
    throw new AppError(
      'This verification code has expired. Please request a new code.',
      400,
      'OTP_EXPIRED'
    );
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    await delegate.update({
      where: { id: record.id },
      data: { invalidatedAt: now },
    });
    throw new AppError(
      'Too many incorrect attempts. Please request a new verification code.',
      429,
      'OTP_MAX_ATTEMPTS'
    );
  }

  const expectedHash = hashOtp(userId, purpose, otp);
  const matches = verifyTimingSafeHash(record.tokenHash, expectedHash);

  if (!matches) {
    const nextAttempts = record.attempts + 1;
    const locked = nextAttempts >= OTP_MAX_ATTEMPTS;

    await delegate.update({
      where: { id: record.id },
      data: {
        attempts: nextAttempts,
        ...(locked ? { invalidatedAt: new Date() } : {}),
      },
    });

    if (locked) {
      throw new AppError(
        'Too many incorrect attempts. Please request a new verification code.',
        429,
        'OTP_MAX_ATTEMPTS',
        { attemptsRemaining: 0 }
      );
    }

    const attemptsRemaining = OTP_MAX_ATTEMPTS - nextAttempts;
    throw new AppError(
      `Incorrect verification code. ${attemptsRemaining} ${
        attemptsRemaining === 1 ? 'attempt' : 'attempts'
      } remaining.`,
      400,
      'INVALID_OTP',
      { attemptsRemaining }
    );
  }

  return record;
}

const googleClient = new OAuth2Client();

export function formatUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    avatarUrl: getSignedAvatarUrl(user.avatarPublicId, user.avatarVersion),
    emailVerified: user.emailVerified,
    onboardingCompleted: user.onboardingCompleted,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
  };
}

async function createSessionTokens(user, meta = {}) {
  const sessionId = crypto.randomUUID();
  const familyId = crypto.randomUUID();
  const refreshToken = signRefreshJwt({ userId: user.id, sessionId, familyId });
  const expiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));

  await prisma.authSession.create({
    data: {
      id: sessionId,
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      familyId,
      userAgent: meta.userAgent?.slice(0, 255) || null,
      ipAddress: meta.ipAddress?.slice(0, 64) || null,
      expiresAt,
    },
  });

  const accessToken = signAccessToken(user);
  return { accessToken, refreshToken };
}

async function issueAndSendVerificationOtp(user, { bypassCooldown = false } = {}) {
  const now = new Date();

  if (!bypassCooldown) {
    const latest = await prisma.emailVerificationToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

    if (latest) {
      const elapsedMs = now.getTime() - latest.createdAt.getTime();
      if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        throw new AppError(
          `Please wait ${retryAfterSeconds}s before requesting a new code.`,
          429,
          'OTP_COOLDOWN',
          { retryAfterSeconds }
        );
      }
    }
  }

  const otp = generateSixDigitOtp();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  const createdRecord = await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
        invalidatedAt: null,
      },
      data: { invalidatedAt: now },
    });

    return tx.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: hashOtp(user.id, 'email_verification', otp),
        expiresAt,
      },
    });
  });

  const emailResult = await sendVerificationEmail({
    to: user.email,
    fullName: user.fullName,
    otp,
  }).catch(() => ({ sent: false, reason: 'EMAIL_SEND_FAILED' }));

  if (!emailResult.sent) {
    await prisma.emailVerificationToken.update({
      where: { id: createdRecord.id },
      data: { invalidatedAt: new Date() },
    });
  }

  return {
    emailVerificationSent: emailResult.sent,
    emailReason: emailResult.reason || null,
    retryAfterSeconds: emailResult.sent ? 60 : 0,
  };
}

export async function registerUser({ fullName, email, password }) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (!existing.emailVerified) {
      throw new AppError(
        'An account with this email is pending verification. Please log in to verify your email.',
        409,
        'EMAIL_PENDING_VERIFICATION'
      );
    }
    throw new AppError('An account with this email already exists', 409, 'EMAIL_ALREADY_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      email,
      fullName,
      passwordHash,
      emailVerified: false,
    },
  });

  const otpDispatch = await issueAndSendVerificationOtp(user, { bypassCooldown: true });

  return {
    requiresEmailVerification: true,
    email: user.email,
    verificationToken: signVerificationChallengeToken(user),
    emailVerificationSent: otpDispatch.emailVerificationSent,
    retryAfterSeconds: otpDispatch.retryAfterSeconds,
    emailConfigured: env.isEmailConfigured,
  };
}

export async function loginUser({ email, password }, meta) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (user.googleId && !user.passwordHash) {
    throw new AppError(
      'Your email is verified with Google. Please continue with Google.',
      400,
      'GOOGLE_ACCOUNT'
    );
  }

  if (!user.passwordHash) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (!user.emailVerified) {
    const latest = await prisma.emailVerificationToken.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, expiresAt: true, usedAt: true, invalidatedAt: true },
    });

    const nowMs = Date.now();
    const cooldownRemaining = latest
      ? Math.max(0, Math.ceil((OTP_RESEND_COOLDOWN_MS - (nowMs - latest.createdAt.getTime())) / 1000))
      : 0;

    let emailVerificationSent = false;
    let retryAfterSeconds = cooldownRemaining;

    const hasActiveValidOtp =
      latest &&
      !latest.usedAt &&
      !latest.invalidatedAt &&
      latest.expiresAt.getTime() > nowMs;

    if (!hasActiveValidOtp && cooldownRemaining === 0) {
      const dispatch = await issueAndSendVerificationOtp(user, { bypassCooldown: true });
      emailVerificationSent = dispatch.emailVerificationSent;
      retryAfterSeconds = dispatch.retryAfterSeconds;
    }

    throw new AppError(
      'Please verify your email address to continue.',
      403,
      'EMAIL_NOT_VERIFIED',
      {
        email: user.email,
        verificationToken: signVerificationChallengeToken(user),
        emailVerificationSent,
        retryAfterSeconds,
        emailConfigured: env.isEmailConfigured,
      }
    );
  }

  const tokens = await createSessionTokens(user, meta);

  return {
    user: formatUser(user),
    tokens,
  };
}

export async function authenticateWithGoogle({ idToken }, meta) {
  if (!env.isGoogleAuthConfigured) {
    throw new AppError(
      'Google Sign-In is not configured on this server yet',
      503,
      'GOOGLE_AUTH_NOT_CONFIGURED'
    );
  }

  let ticket;
  try {
    ticket = await googleClient.verifyIdToken({
      idToken,
      audience: env.googleAudiences,
    });
  } catch {
    throw new AppError('Invalid or expired Google sign-in token', 401, 'INVALID_GOOGLE_TOKEN');
  }

  const payload = ticket.getPayload();
  const validIssuers = new Set(['accounts.google.com', 'https://accounts.google.com']);
  if (
    !payload ||
    !validIssuers.has(payload.iss) ||
    !payload.sub ||
    !payload.email ||
    !payload.email_verified
  ) {
    throw new AppError(
      'Google account must have a verified email address',
      401,
      'GOOGLE_EMAIL_UNVERIFIED'
    );
  }

  const googleId = payload.sub;
  const email = payload.email.toLowerCase();
  const fullName = payload.name?.trim() || email.split('@')[0];

  let user = await prisma.user.findUnique({ where: { googleId } });
  let isNewUser = false;

  if (!user) {
    const result = await prisma.$transaction(async (tx) => {
      const existingByEmail = await tx.user.findUnique({ where: { email } });
      if (existingByEmail) {
        if (existingByEmail.passwordHash && !existingByEmail.googleId) {
          throw new AppError(
            'This email already has an existing GiftMimo account. Please log in using your email and password.',
            409,
            'EXISTING_PASSWORD_ACCOUNT'
          );
        }

        if (!existingByEmail.emailVerified) {
          throw new AppError(
            'An unverified account with this email already exists. Please verify your email before signing in with Google.',
            409,
            'ACCOUNT_LINK_REQUIRES_VERIFICATION'
          );
        }

        const updated = await tx.user.update({
          where: { id: existingByEmail.id },
          data: { googleId },
        });
        return { user: updated, created: false, linked: true };
      }

      const created = await tx.user.create({
        data: {
          email,
          googleId,
          fullName,
          emailVerified: true,
        },
      });
      return { user: created, created: true, linked: false };
    });

    user = result.user;
    isNewUser = result.created;

    if (result.created) {
      void sendWelcomeEmail({
        to: user.email,
        fullName: user.fullName,
      }).catch(() => {});
    } else if (result.linked) {
      void sendSecurityNotificationEmail({
        to: user.email,
        fullName: user.fullName,
        headline: 'Google Sign-In linked to your account',
        summary: 'Google Sign-In was linked to your GiftMimo account.',
        actionHint: 'If this was you, no action is needed. Otherwise, change your password and review your account settings.',
      }).catch(() => {});
    }
  }

  const tokens = await createSessionTokens(user, meta);

  return {
    user: formatUser(user),
    tokens,
    isNewUser,
  };
}

export async function refreshSession({ refreshToken }, meta) {
  let payload;
  try {
    payload = verifyRefreshJwt(refreshToken);
  } catch {
    throw new AppError('Session expired. Please log in again.', 401, 'REFRESH_TOKEN_INVALID');
  }

  if (payload.type !== 'refresh' || !payload.sub || !payload.sid) {
    throw new AppError('Invalid refresh token', 401, 'REFRESH_TOKEN_INVALID');
  }

  const tokenHash = hashToken(refreshToken);
  const existingSession = await prisma.authSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!existingSession || existingSession.userId !== payload.sub) {
    throw new AppError('Session not found. Please log in again.', 401, 'REFRESH_TOKEN_INVALID');
  }

  if (!existingSession.user.emailVerified) {
    throw new AppError('Email verification is required.', 403, 'EMAIL_NOT_VERIFIED');
  }

  if (existingSession.revokedAt) {
    await prisma.authSession.updateMany({
      where: { familyId: existingSession.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    void sendSecurityNotificationEmail({
      to: existingSession.user.email,
      fullName: existingSession.user.fullName,
      headline: 'Suspicious session activity detected',
      summary:
        'A previously used sign-in token was replayed, so GiftMimo signed out that session family to keep your memories safe.',
      actionHint: 'Please log in again and change your password if you notice any unfamiliar activity.',
    }).catch(() => {});

    throw new AppError(
      'Your session was revoked for security. Please log in again.',
      401,
      'TOKEN_REUSE_DETECTED'
    );
  }

  if (existingSession.expiresAt <= new Date()) {
    throw new AppError('Session expired. Please log in again.', 401, 'REFRESH_TOKEN_EXPIRED');
  }

  const newSessionId = crypto.randomUUID();
  const newRefreshToken = signRefreshJwt({
    userId: existingSession.userId,
    sessionId: newSessionId,
    familyId: existingSession.familyId,
  });
  const newExpiresAt = new Date(Date.now() + parseDurationMs(env.JWT_REFRESH_EXPIRES_IN));

  await prisma.$transaction(async (tx) => {
    await tx.authSession.create({
      data: {
        id: newSessionId,
        userId: existingSession.userId,
        tokenHash: hashToken(newRefreshToken),
        familyId: existingSession.familyId,
        userAgent: meta.userAgent?.slice(0, 255) || null,
        ipAddress: meta.ipAddress?.slice(0, 64) || null,
        expiresAt: newExpiresAt,
      },
    });
    await tx.authSession.update({
      where: { id: existingSession.id },
      data: {
        revokedAt: new Date(),
        replacedById: newSessionId,
      },
    });
  });

  return {
    user: formatUser(existingSession.user),
    tokens: {
      accessToken: signAccessToken(existingSession.user),
      refreshToken: newRefreshToken,
    },
  };
}

export async function logoutSession({ refreshToken }) {
  if (!refreshToken) return;
  const tokenHash = hashToken(refreshToken);
  await prisma.authSession.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function resendEmailVerification({ email }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new AppError('No pending account found for this email address.', 404, 'NOT_FOUND');
  }

  if (user.emailVerified) {
    throw new AppError(
      'This email is already verified. Please log in.',
      409,
      'ALREADY_VERIFIED'
    );
  }

  const otpDispatch = await issueAndSendVerificationOtp(user);

  return {
    emailVerificationSent: otpDispatch.emailVerificationSent,
    retryAfterSeconds: otpDispatch.retryAfterSeconds,
    emailConfigured: env.isEmailConfigured,
  };
}

export async function changePendingVerificationEmail({ verificationToken, newEmail }) {
  let payload;
  try {
    payload = verifyVerificationChallengeToken(verificationToken);
  } catch {
    throw new AppError(
      'Your verification session has expired. Please log in again.',
      401,
      'VERIFICATION_SESSION_EXPIRED'
    );
  }

  if (payload.type !== 'email_verification' || !payload.sub) {
    throw new AppError('Invalid verification session.', 401, 'UNAUTHORIZED');
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) {
    throw new AppError('Account not found.', 404, 'NOT_FOUND');
  }

  if (user.emailVerified) {
    throw new AppError('This email is already verified. Please log in.', 409, 'ALREADY_VERIFIED');
  }

  if (newEmail === user.email) {
    throw new AppError('Please enter a different email address.', 400, 'SAME_EMAIL');
  }

  const emailInUse = await prisma.user.findUnique({ where: { email: newEmail } });
  if (emailInUse) {
    throw new AppError('An account with this email already exists.', 409, 'EMAIL_ALREADY_EXISTS');
  }

  const now = new Date();
  const updatedUser = await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
        invalidatedAt: null,
      },
      data: { invalidatedAt: now },
    });

    return tx.user.update({
      where: { id: user.id },
      data: { email: newEmail },
    });
  });

  const otpDispatch = await issueAndSendVerificationOtp(updatedUser, { bypassCooldown: true });

  return {
    email: updatedUser.email,
    verificationToken: signVerificationChallengeToken(updatedUser),
    emailVerificationSent: otpDispatch.emailVerificationSent,
    retryAfterSeconds: otpDispatch.retryAfterSeconds,
    emailConfigured: env.isEmailConfigured,
  };
}

export async function verifyEmailOtp({ email, otp }, meta) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new AppError('Invalid verification code.', 400, 'INVALID_OTP');
  }

  if (user.emailVerified) {
    throw new AppError(
      'This email is already verified. Please log in.',
      409,
      'ALREADY_VERIFIED'
    );
  }

  const record = await verifyActiveOtpRecord({
    delegate: prisma.emailVerificationToken,
    userId: user.id,
    purpose: 'email_verification',
    otp,
  });

  const now = new Date();
  const verifiedUser = await prisma.$transaction(async (tx) => {
    const consumed = await tx.emailVerificationToken.updateMany({
      where: {
        id: record.id,
        usedAt: null,
        invalidatedAt: null,
      },
      data: { usedAt: now },
    });
    if (consumed.count === 0) {
      throw new AppError(
        'This verification code has already been used. Please request a new code.',
        400,
        'OTP_INVALID_OR_EXPIRED'
      );
    }

    const updatedUser = await tx.user.updateMany({
      where: { id: user.id, emailVerified: false },
      data: { emailVerified: true },
    });
    if (updatedUser.count === 0) {
      throw new AppError(
        'This email is already verified. Please log in.',
        409,
        'ALREADY_VERIFIED'
      );
    }

    await tx.emailVerificationToken.updateMany({
      where: {
        userId: user.id,
        id: { not: record.id },
        usedAt: null,
        invalidatedAt: null,
      },
      data: { invalidatedAt: now },
    });

    return tx.user.findUnique({ where: { id: user.id } });
  });

  const tokens = await createSessionTokens(verifiedUser, meta);

  void sendWelcomeEmail({
    to: verifiedUser.email,
    fullName: verifiedUser.fullName,
  }).catch(() => {});

  return {
    user: formatUser(verifiedUser),
    tokens,
  };
}

export async function requestPasswordReset({ email }) {
  const now = new Date();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.passwordHash) {
    enforceNonEnumeratingResetCooldown(email, now.getTime());
    return {
      retryAfterSeconds: env.isEmailConfigured ? 60 : 0,
      emailConfigured: env.isEmailConfigured,
    };
  }

  const latest = await prisma.passwordResetToken.findFirst({
    where: { userId: user.id },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });

  if (latest) {
    const elapsedMs = now.getTime() - latest.createdAt.getTime();
    if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
      throw new AppError(
        `Please wait ${retryAfterSeconds}s before requesting a new code.`,
        429,
        'OTP_COOLDOWN',
        { retryAfterSeconds }
      );
    }
  }

  const otp = generateSixDigitOtp();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  const createdRecord = await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        invalidatedAt: null,
        OR: [
          { usedAt: null },
          { resetAuthHash: { not: null }, resetAuthUsedAt: null },
        ],
      },
      data: { invalidatedAt: now },
    });

    return tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashOtp(user.id, 'password_reset', otp),
        expiresAt,
      },
    });
  });

  const emailResult = await sendPasswordResetEmail({
    to: user.email,
    fullName: user.fullName,
    otp,
  }).catch(() => ({ sent: false, reason: 'EMAIL_SEND_FAILED' }));

  if (!emailResult.sent) {
    await prisma.passwordResetToken.update({
      where: { id: createdRecord.id },
      data: { invalidatedAt: new Date() },
    });
  }

  return {
    retryAfterSeconds: env.isEmailConfigured ? 60 : 0,
    emailConfigured: env.isEmailConfigured,
  };
}

export async function verifyPasswordResetOtp({ email, otp }) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.passwordHash) {
    throw new AppError(
      'Invalid or expired verification code. Please request a new code.',
      400,
      'OTP_INVALID_OR_EXPIRED'
    );
  }

  const record = await verifyActiveOtpRecord({
    delegate: prisma.passwordResetToken,
    userId: user.id,
    purpose: 'password_reset',
    otp,
  });

  const now = new Date();
  const rawResetToken = generateRandomToken(32);
  const resetAuthHash = hashResetAuthorizationToken(rawResetToken);
  const resetAuthExpiresAt = new Date(now.getTime() + RESET_AUTH_TTL_MS);

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: record.id,
        usedAt: null,
        invalidatedAt: null,
      },
      data: {
        usedAt: now,
        resetAuthHash,
        resetAuthExpiresAt,
      },
    });

    if (consumed.count === 0) {
      throw new AppError(
        'Invalid or expired verification code. Please request a new code.',
        400,
        'OTP_INVALID_OR_EXPIRED'
      );
    }

    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        id: { not: record.id },
        invalidatedAt: null,
      },
      data: { invalidatedAt: now },
    });
  });

  return {
    resetToken: rawResetToken,
    expiresInSeconds: Math.floor(RESET_AUTH_TTL_MS / 1000),
  };
}

export async function resetPassword({ resetToken, newPassword }) {
  const resetAuthHash = hashResetAuthorizationToken(resetToken);
  const record = await prisma.passwordResetToken.findUnique({
    where: { resetAuthHash },
    include: {
      user: {
        select: { id: true, email: true, fullName: true, passwordHash: true },
      },
    },
  });

  const now = new Date();
  if (
    !record ||
    !record.usedAt ||
    record.invalidatedAt ||
    record.resetAuthUsedAt ||
    !record.resetAuthExpiresAt ||
    record.resetAuthExpiresAt <= now ||
    !record.user?.passwordHash
  ) {
    throw new AppError(
      'Password reset authorization is invalid or has expired. Please request a new code.',
      400,
      'INVALID_RESET_TOKEN'
    );
  }

  const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

  await prisma.$transaction(async (tx) => {
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: record.id,
        resetAuthUsedAt: null,
        invalidatedAt: null,
      },
      data: { resetAuthUsedAt: now },
    });

    if (consumed.count === 0) {
      throw new AppError(
        'Password reset authorization is invalid or has expired. Please request a new code.',
        400,
        'INVALID_RESET_TOKEN'
      );
    }

    await tx.user.update({
      where: { id: record.userId },
      data: { passwordHash },
    });

    await tx.passwordResetToken.updateMany({
      where: {
        userId: record.userId,
        id: { not: record.id },
        invalidatedAt: null,
      },
      data: { invalidatedAt: now },
    });

    await tx.authSession.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: now },
    });
  });

  if (record.user?.email) {
    void sendPasswordChangedEmail({
      to: record.user.email,
      fullName: record.user.fullName,
    }).catch(() => {});
  }
}
