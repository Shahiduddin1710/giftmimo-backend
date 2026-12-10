import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { getSignedGiftImageUrls } from '../../services/image.service.js';
import { serializeGift } from '../gifts/gifts.serializer.js';

function formatOccasion(occasion) {
  const latestGift = occasion.gifts?.[0] ?? null;
  const coverSource = occasion.coverPublicId
    ? getSignedGiftImageUrls(occasion.coverPublicId, occasion.coverVersion)
    : latestGift
      ? getSignedGiftImageUrls(latestGift.imagePublicId, latestGift.imageVersion)
      : { thumbnailUrl: null, imageUrl: null };

  return {
    id: occasion.id,
    name: occasion.name,
    date: occasion.date,
    icon: occasion.icon,
    notes: occasion.notes,
    giftsCount: occasion._count?.gifts ?? 0,
    coverThumbnailUrl: coverSource.thumbnailUrl,
    createdAt: occasion.createdAt,
    updatedAt: occasion.updatedAt,
  };
}

export async function listOccasions(userId) {
  const occasions = await prisma.occasion.findMany({
    where: { userId },
    orderBy: [{ date: { sort: 'desc', nulls: 'last' } }, { updatedAt: 'desc' }],
    include: {
      _count: { select: { gifts: true } },
      gifts: {
        take: 1,
        orderBy: { receivedDate: 'desc' },
        select: { imagePublicId: true, imageVersion: true },
      },
    },
  });

  return occasions.map(formatOccasion);
}

export async function getOccasionById(userId, id, { page = 1, limit = 20 } = {}) {
  const occasion = await prisma.occasion.findFirst({
    where: { id, userId },
    include: {
      _count: { select: { gifts: true } },
      gifts: {
        take: 1,
        orderBy: { receivedDate: 'desc' },
        select: { imagePublicId: true, imageVersion: true },
      },
    },
  });

  if (!occasion) {
    throw new AppError('Occasion not found', 404, 'NOT_FOUND');
  }

  const skip = (page - 1) * limit;
  const [gifts, total] = await Promise.all([
    prisma.gift.findMany({
      where: { userId, occasionId: id },
      orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
      skip,
      take: limit,
      include: {
        sender: true,
        occasion: true,
        familyProfile: true,
      },
    }),
    prisma.gift.count({ where: { userId, occasionId: id } }),
  ]);

  return {
    occasion: formatOccasion(occasion),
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

export async function createOccasion(userId, data) {
  const existing = await prisma.occasion.findFirst({
    where: {
      userId,
      name: { equals: data.name, mode: 'insensitive' },
    },
  });

  if (existing) {
    throw new AppError('An occasion with this name already exists', 409, 'DUPLICATE_OCCASION');
  }

  const created = await prisma.occasion.create({
    data: {
      userId,
      name: data.name,
      date: data.date ?? null,
      icon: data.icon ?? null,
      notes: data.notes ?? null,
    },
    include: {
      _count: { select: { gifts: true } },
    },
  });

  return formatOccasion(created);
}

export async function updateOccasion(userId, id, data) {
  const existing = await prisma.occasion.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    throw new AppError('Occasion not found', 404, 'NOT_FOUND');
  }

  if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
    const duplicate = await prisma.occasion.findFirst({
      where: {
        userId,
        id: { not: id },
        name: { equals: data.name, mode: 'insensitive' },
      },
    });
    if (duplicate) {
      throw new AppError('An occasion with this name already exists', 409, 'DUPLICATE_OCCASION');
    }
  }

  const updated = await prisma.occasion.update({
    where: { id },
    data,
    include: {
      _count: { select: { gifts: true } },
      gifts: {
        take: 1,
        orderBy: { receivedDate: 'desc' },
        select: { imagePublicId: true, imageVersion: true },
      },
    },
  });

  return formatOccasion(updated);
}

export async function deleteOccasion(userId, id) {
  const existing = await prisma.occasion.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    throw new AppError('Occasion not found', 404, 'NOT_FOUND');
  }

  await prisma.occasion.delete({ where: { id } });
}
