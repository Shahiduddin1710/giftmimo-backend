import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { getSignedGiftImageUrls } from '../../services/image.service.js';
import { serializeGift } from '../gifts/gifts.serializer.js';

function formatSender(sender) {
  const latestGift = sender.gifts?.[0] ?? null;
  const latestImage = latestGift
    ? getSignedGiftImageUrls(latestGift.imagePublicId, latestGift.imageVersion)
    : { thumbnailUrl: null };

  return {
    id: sender.id,
    name: sender.name,
    relationship: sender.relationship,
    notes: sender.notes,
    giftsCount: sender._count?.gifts ?? 0,
    lastGiftedAt: latestGift?.receivedDate ?? null,
    latestGiftThumbnailUrl: latestImage.thumbnailUrl,
    createdAt: sender.createdAt,
    updatedAt: sender.updatedAt,
  };
}

export async function listSenders(userId, { q } = {}) {
  const where = {
    userId,
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { relationship: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const senders = await prisma.giftSender.findMany({
    where,
    orderBy: [{ name: 'asc' }],
    include: {
      _count: { select: { gifts: true } },
      gifts: {
        take: 1,
        orderBy: { receivedDate: 'desc' },
        select: { receivedDate: true, imagePublicId: true, imageVersion: true },
      },
    },
  });

  return senders.map(formatSender);
}

export async function getSenderById(userId, id, { page = 1, limit = 20 } = {}) {
  const sender = await prisma.giftSender.findFirst({
    where: { id, userId },
    include: {
      _count: { select: { gifts: true } },
      gifts: {
        take: 1,
        orderBy: { receivedDate: 'desc' },
        select: { receivedDate: true, imagePublicId: true, imageVersion: true },
      },
    },
  });

  if (!sender) {
    throw new AppError('Sender not found', 404, 'NOT_FOUND');
  }

  const skip = (page - 1) * limit;
  const [gifts, total] = await Promise.all([
    prisma.gift.findMany({
      where: { userId, senderId: id },
      orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: limit,
      include: {
        sender: true,
        occasion: true,
        familyProfile: true,
      },
    }),
    prisma.gift.count({ where: { userId, senderId: id } }),
  ]);

  return {
    sender: formatSender(sender),
    gifts: gifts.map(serializeGift),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: skip + gifts.length < total,
    },
  };
}

export async function createSender(userId, data) {
  const existing = await prisma.giftSender.findFirst({
    where: {
      userId,
      name: { equals: data.name, mode: 'insensitive' },
    },
  });

  if (existing) {
    throw new AppError('A sender with this name already exists', 409, 'DUPLICATE_SENDER');
  }

  const created = await prisma.giftSender.create({
    data: {
      userId,
      name: data.name,
      relationship: data.relationship ?? null,
      notes: data.notes ?? null,
    },
    include: {
      _count: { select: { gifts: true } },
    },
  });

  return formatSender(created);
}

export async function updateSender(userId, id, data) {
  const existing = await prisma.giftSender.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    throw new AppError('Sender not found', 404, 'NOT_FOUND');
  }

  if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
    const duplicate = await prisma.giftSender.findFirst({
      where: {
        userId,
        id: { not: id },
        name: { equals: data.name, mode: 'insensitive' },
      },
    });
    if (duplicate) {
      throw new AppError('A sender with this name already exists', 409, 'DUPLICATE_SENDER');
    }
  }

  const updated = await prisma.giftSender.update({
    where: { id },
    data,
    include: {
      _count: { select: { gifts: true } },
      gifts: {
        take: 1,
        orderBy: { receivedDate: 'desc' },
        select: { receivedDate: true, imagePublicId: true, imageVersion: true },
      },
    },
  });

  return formatSender(updated);
}

export async function deleteSender(userId, id) {
  const existing = await prisma.giftSender.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    throw new AppError('Sender not found', 404, 'NOT_FOUND');
  }

  await prisma.giftSender.delete({ where: { id } });
}
