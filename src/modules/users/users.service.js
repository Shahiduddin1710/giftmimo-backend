import bcrypt from 'bcryptjs';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { formatUser } from '../auth/auth.service.js';
import { deleteAuthenticatedImage, uploadAvatarImage } from '../../services/image.service.js';
import {
  sendPasswordChangedEmail,
  sendSecurityNotificationEmail,
} from '../../services/email.service.js';

export async function getCurrentUser(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      _count: {
        select: {
          gifts: true,
          occasions: true,
          familyProfiles: true,
          senders: true,
          moneyGifts: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError('User not found', 404, 'NOT_FOUND');
  }

  return {
    ...formatUser(user),
    stats: {
      giftsCount: user._count.gifts,
      occasionsCount: user._count.occasions,
      familyProfilesCount: user._count.familyProfiles,
      sendersCount: user._count.senders,
      moneyGiftsCount: user._count.moneyGifts,
    },
  };
}

export async function updateCurrentUser(userId, data) {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
      ...(data.onboardingCompleted !== undefined
        ? { onboardingCompleted: data.onboardingCompleted }
        : {}),
    },
  });

  return formatUser(updated);
}

export async function updateAvatar(userId, fileBuffer) {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarPublicId: true },
  });
  if (!existing) {
    throw new AppError('User not found', 404, 'NOT_FOUND');
  }

  const uploaded = await uploadAvatarImage(fileBuffer, userId);

  let updated;
  try {
    updated = await prisma.user.update({
      where: { id: userId },
      data: {
        avatarPublicId: uploaded.publicId,
        avatarVersion: uploaded.version,
      },
    });
  } catch (err) {
    await deleteAuthenticatedImage(uploaded.publicId);
    throw err;
  }

  if (existing.avatarPublicId && existing.avatarPublicId !== uploaded.publicId) {
    await deleteAuthenticatedImage(existing.avatarPublicId);
  }

  return formatUser(updated);
}

export async function removeAvatar(userId) {
  const existing = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarPublicId: true },
  });
  if (!existing) {
    throw new AppError('User not found', 404, 'NOT_FOUND');
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      avatarPublicId: null,
      avatarVersion: null,
    },
  });

  if (existing.avatarPublicId) {
    await deleteAuthenticatedImage(existing.avatarPublicId);
  }

  return formatUser(updated);
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new AppError('User not found', 404, 'NOT_FOUND');
  }

  if (!user.passwordHash) {
    throw new AppError(
      'This account uses Google Sign-In and does not have a password yet',
      400,
      'NO_PASSWORD_SET'
    );
  }

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError('Current password is incorrect', 400, 'INVALID_PASSWORD');
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash },
    });
    await tx.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  });

  void sendPasswordChangedEmail({
    to: user.email,
    fullName: user.fullName,
  }).catch(() => {});
}

export async function deleteAccount(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      avatarPublicId: true,
      gifts: { select: { imagePublicId: true } },
      occasions: { select: { coverPublicId: true } },
    },
  });

  if (!user) {
    throw new AppError('User not found', 404, 'NOT_FOUND');
  }

  const assetIds = [
    user.avatarPublicId,
    ...user.gifts.map((g) => g.imagePublicId),
    ...user.occasions.map((o) => o.coverPublicId),
  ].filter(Boolean);

  await prisma.user.delete({ where: { id: userId } });

  // Clean up Cloudinary assets after DB cascade deletion
  await Promise.allSettled(assetIds.map((publicId) => deleteAuthenticatedImage(publicId)));

  void sendSecurityNotificationEmail({
    to: user.email,
    fullName: user.fullName,
    headline: 'Your GiftMimo account was deleted',
    summary:
      'Your GiftMimo account and all saved gift photographs, occasions, and family profiles have been permanently removed.',
    actionHint: 'If you did not request this deletion, please contact GiftMimo support immediately.',
  }).catch(() => {});
}
