import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { deleteAuthenticatedImage, uploadGiftImage } from '../../services/image.service.js';
import { serializeGift } from './gifts.serializer.js';

async function resolveFamilyProfileId(tx, userId, familyProfileId) {
  if (familyProfileId === undefined) return undefined;
  if (familyProfileId === null) return null;

  const profile = await tx.familyProfile.findFirst({
    where: { id: familyProfileId, userId },
    select: { id: true },
  });
  if (!profile) {
    throw new AppError('Selected family profile was not found', 404, 'PROFILE_NOT_FOUND');
  }
  return profile.id;
}

async function resolveSenderId(tx, userId, { senderId, senderName }) {
  if (senderId !== undefined) {
    if (senderId === null && !senderName) return null;
    if (senderId) {
      const existing = await tx.giftSender.findFirst({
        where: { id: senderId, userId },
        select: { id: true },
      });
      if (!existing) {
        throw new AppError('Selected sender was not found', 404, 'SENDER_NOT_FOUND');
      }
      return existing.id;
    }
  }

  if (senderName === undefined) return undefined;
  if (senderName === null) return null;

  const existingByName = await tx.giftSender.findFirst({
    where: {
      userId,
      name: { equals: senderName, mode: 'insensitive' },
    },
    select: { id: true },
  });
  if (existingByName) return existingByName.id;

  const created = await tx.giftSender.create({
    data: { userId, name: senderName },
    select: { id: true },
  });
  return created.id;
}

async function resolveOccasionId(tx, userId, { occasionId, occasionName, receivedDate }) {
  if (occasionId !== undefined) {
    if (occasionId === null && !occasionName) return null;
    if (occasionId) {
      const existing = await tx.occasion.findFirst({
        where: { id: occasionId, userId },
        select: { id: true },
      });
      if (!existing) {
        throw new AppError('Selected occasion was not found', 404, 'OCCASION_NOT_FOUND');
      }
      return existing.id;
    }
  }

  if (occasionName === undefined) return undefined;
  if (occasionName === null) return null;

  const existingByName = await tx.occasion.findFirst({
    where: {
      userId,
      name: { equals: occasionName, mode: 'insensitive' },
    },
    select: { id: true },
  });
  if (existingByName) return existingByName.id;

  const created = await tx.occasion.create({
    data: {
      userId,
      name: occasionName,
      date: receivedDate || new Date(),
    },
    select: { id: true },
  });
  return created.id;
}

export async function listGifts(userId, query) {
  const {
    page = 1,
    limit = 20,
    q,
    familyProfileId,
    occasionId,
    senderId,
    category,
    fromDate,
    toDate,
    sort = 'newest',
  } = query;

  const where = {
    userId,
    ...(familyProfileId ? { familyProfileId } : {}),
    ...(occasionId ? { occasionId } : {}),
    ...(senderId ? { senderId } : {}),
    ...(category ? { category: { equals: category, mode: 'insensitive' } } : {}),
    ...(fromDate || toDate
      ? {
          receivedDate: {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { title: { contains: q, mode: 'insensitive' } },
            { notes: { contains: q, mode: 'insensitive' } },
            { category: { contains: q, mode: 'insensitive' } },
            { sender: { name: { contains: q, mode: 'insensitive' } } },
            { occasion: { name: { contains: q, mode: 'insensitive' } } },
            { familyProfile: { name: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  let orderBy;
  if (sort === 'oldest') {
    orderBy = [{ receivedDate: 'asc' }, { createdAt: 'asc' }];
  } else if (sort === 'title_asc') {
    orderBy = [{ title: { sort: 'asc', nulls: 'last' } }, { receivedDate: 'desc' }];
  } else {
    orderBy = [{ receivedDate: 'desc' }, { createdAt: 'desc' }];
  }

  const skip = (page - 1) * limit;
  const [gifts, total] = await Promise.all([
    prisma.gift.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      include: {
        sender: true,
        occasion: true,
        familyProfile: true,
      },
    }),
    prisma.gift.count({ where }),
  ]);

  return {
    items: gifts.map(serializeGift),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: skip + gifts.length < total,
    },
  };
}

export async function getGiftById(userId, id) {
  const gift = await prisma.gift.findFirst({
    where: { id, userId },
    include: {
      sender: true,
      occasion: true,
      familyProfile: true,
    },
  });

  if (!gift) {
    throw new AppError('Gift not found', 404, 'NOT_FOUND');
  }

  return serializeGift(gift);
}

export async function createGift(userId, data, fileBuffer) {
  if (!fileBuffer) {
    throw new AppError('A gift photo is required', 400, 'IMAGE_REQUIRED');
  }

  const uploaded = await uploadGiftImage(fileBuffer, userId);

  try {
    const gift = await prisma.$transaction(async (tx) => {
      const familyProfileId = await resolveFamilyProfileId(tx, userId, data.familyProfileId);
      const receivedDate = data.receivedDate ?? new Date();
      const senderId = await resolveSenderId(tx, userId, {
        senderId: data.senderId,
        senderName: data.senderName,
      });
      const occasionId = await resolveOccasionId(tx, userId, {
        occasionId: data.occasionId,
        occasionName: data.occasionName,
        receivedDate,
      });

      return tx.gift.create({
        data: {
          userId,
          title: data.title ?? null,
          notes: data.notes ?? null,
          category: data.category ?? null,
          receivedDate,
          imagePublicId: uploaded.publicId,
          imageVersion: uploaded.version,
          imageFormat: uploaded.format,
          imageWidth: uploaded.width,
          imageHeight: uploaded.height,
          imageBytes: uploaded.bytes,
          senderId: senderId ?? null,
          occasionId: occasionId ?? null,
          familyProfileId: familyProfileId ?? null,
        },
        include: {
          sender: true,
          occasion: true,
          familyProfile: true,
        },
      });
    });

    return serializeGift(gift);
  } catch (err) {
    // Clean up orphaned Cloudinary image if database transaction failed
    await deleteAuthenticatedImage(uploaded.publicId);
    throw err;
  }
}

export async function updateGift(userId, id, data, fileBuffer = null) {
  const existing = await prisma.gift.findFirst({
    where: { id, userId },
  });

  if (!existing) {
    throw new AppError('Gift not found', 404, 'NOT_FOUND');
  }

  let uploaded = null;
  if (fileBuffer) {
    uploaded = await uploadGiftImage(fileBuffer, userId);
  }

  let updated;
  try {
    updated = await prisma.$transaction(async (tx) => {
      const familyProfileId = await resolveFamilyProfileId(tx, userId, data.familyProfileId);
      const senderId = await resolveSenderId(tx, userId, {
        senderId: data.senderId,
        senderName: data.senderName,
      });
      const occasionId = await resolveOccasionId(tx, userId, {
        occasionId: data.occasionId,
        occasionName: data.occasionName,
        receivedDate: data.receivedDate ?? existing.receivedDate,
      });

      return tx.gift.update({
        where: { id },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          ...(data.category !== undefined ? { category: data.category } : {}),
          ...(data.receivedDate !== undefined ? { receivedDate: data.receivedDate } : {}),
          ...(familyProfileId !== undefined ? { familyProfileId } : {}),
          ...(senderId !== undefined ? { senderId } : {}),
          ...(occasionId !== undefined ? { occasionId } : {}),
          ...(uploaded
            ? {
                imagePublicId: uploaded.publicId,
                imageVersion: uploaded.version,
                imageFormat: uploaded.format,
                imageWidth: uploaded.width,
                imageHeight: uploaded.height,
                imageBytes: uploaded.bytes,
              }
            : {}),
        },
        include: {
          sender: true,
          occasion: true,
          familyProfile: true,
        },
      });
    });
  } catch (err) {
    if (uploaded) {
      await deleteAuthenticatedImage(uploaded.publicId);
    }
    throw err;
  }

  if (uploaded && existing.imagePublicId && existing.imagePublicId !== uploaded.publicId) {
    await deleteAuthenticatedImage(existing.imagePublicId);
  }

  return serializeGift(updated);
}

export async function deleteGift(userId, id) {
  const existing = await prisma.gift.findFirst({
    where: { id, userId },
    select: { id: true, imagePublicId: true },
  });

  if (!existing) {
    throw new AppError('Gift not found', 404, 'NOT_FOUND');
  }

  await prisma.gift.delete({ where: { id } });

  if (existing.imagePublicId) {
    await deleteAuthenticatedImage(existing.imagePublicId);
  }
}
