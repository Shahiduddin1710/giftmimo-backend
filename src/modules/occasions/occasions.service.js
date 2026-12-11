import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { getSignedGiftImageUrls } from '../../services/image.service.js';
import { serializeGift } from '../gifts/gifts.serializer.js';
import { serializeMoneyGift } from '../money/money.serializer.js';

function collectFamilyProfiles(gifts = [], moneyGifts = []) {
  const byId = new Map();
  for (const g of gifts) {
    if (g.familyProfile && !byId.has(g.familyProfile.id)) {
      byId.set(g.familyProfile.id, g.familyProfile);
    }
  }
  for (const m of moneyGifts) {
    if (m.familyProfile && !byId.has(m.familyProfile.id)) {
      byId.set(m.familyProfile.id, m.familyProfile);
    }
  }
  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function formatOccasion(occasion) {
  const gifts = occasion.gifts ?? [];
  const moneyGifts = occasion.moneyGifts ?? [];
  const latestGift = gifts[0] ?? null;

  const coverSource = occasion.coverPublicId
    ? getSignedGiftImageUrls(occasion.coverPublicId, occasion.coverVersion)
    : latestGift
      ? getSignedGiftImageUrls(latestGift.imagePublicId, latestGift.imageVersion)
      : { thumbnailUrl: null, imageUrl: null };

  const giftThumbnails = gifts
    .slice(0, 4)
    .map((g) => getSignedGiftImageUrls(g.imagePublicId, g.imageVersion).thumbnailUrl)
    .filter(Boolean);

  const totalMoneyPaise = moneyGifts.reduce(
    (sum, item) => sum + Number(item.amountPaise ?? 0),
    0
  );

  const recentMoneyGifts = moneyGifts.slice(0, 3).map((m) => ({
    id: m.id,
    amountPaise: m.amountPaise,
    senderName: m.senderName,
    receivedDate: m.receivedDate,
    familyProfile: m.familyProfile ?? null,
  }));

  return {
    id: occasion.id,
    name: occasion.name,
    date: occasion.date,
    icon: occasion.icon,
    notes: occasion.notes,
    giftsCount: occasion._count?.gifts ?? gifts.length,
    moneyCount: occasion._count?.moneyGifts ?? moneyGifts.length,
    totalMoneyPaise,
    familyProfiles: collectFamilyProfiles(gifts, moneyGifts),
    coverThumbnailUrl: coverSource.thumbnailUrl,
    giftThumbnails,
    recentMoneyGifts,
    createdAt: occasion.createdAt,
    updatedAt: occasion.updatedAt,
  };
}

const OCCASION_AGG_INCLUDE = {
  _count: { select: { gifts: true, moneyGifts: true } },
  gifts: {
    orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
    select: {
      imagePublicId: true,
      imageVersion: true,
      familyProfile: { select: { id: true, name: true, type: true } },
    },
  },
  moneyGifts: {
    orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
    select: {
      id: true,
      amountPaise: true,
      senderName: true,
      receivedDate: true,
      familyProfile: { select: { id: true, name: true, type: true } },
    },
  },
};

export async function listOccasions(userId, query = {}) {
  const {
    page = 1,
    limit = 100,
    q,
    familyProfileId,
    hasGifts,
    hasMoney,
    fromDate,
    toDate,
    sort = 'newest',
  } = query;

  const where = {
    userId,
    ...(familyProfileId
      ? {
          OR: [
            { gifts: { some: { familyProfileId } } },
            { moneyGifts: { some: { familyProfileId } } },
          ],
        }
      : {}),
    ...(fromDate || toDate
      ? {
          date: {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { notes: { contains: q, mode: 'insensitive' } },
            { gifts: { some: { title: { contains: q, mode: 'insensitive' } } } },
            { gifts: { some: { sender: { name: { contains: q, mode: 'insensitive' } } } } },
            { gifts: { some: { familyProfile: { name: { contains: q, mode: 'insensitive' } } } } },
            { moneyGifts: { some: { senderName: { contains: q, mode: 'insensitive' } } } },
            {
              moneyGifts: {
                some: { familyProfile: { name: { contains: q, mode: 'insensitive' } } },
              },
            },
          ],
        }
      : {}),
  };

  const rawOccasions = await prisma.occasion.findMany({
    where,
    include: OCCASION_AGG_INCLUDE,
  });

  let formatted = rawOccasions.map(formatOccasion);

  if (hasGifts === 'true') {
    formatted = formatted.filter((o) => o.giftsCount > 0);
  } else if (hasGifts === 'false') {
    formatted = formatted.filter((o) => o.giftsCount === 0);
  }

  if (hasMoney === 'true') {
    formatted = formatted.filter((o) => o.moneyCount > 0);
  } else if (hasMoney === 'false') {
    formatted = formatted.filter((o) => o.moneyCount === 0);
  }

  formatted.sort((a, b) => {
    const aDate = a.date ? new Date(a.date).getTime() : null;
    const bDate = b.date ? new Date(b.date).getTime() : null;
    const aUpdated = new Date(a.updatedAt).getTime();
    const bUpdated = new Date(b.updatedAt).getTime();

    if (sort === 'name_asc') {
      return a.name.localeCompare(b.name);
    }
    if (sort === 'oldest') {
      if (aDate !== null && bDate !== null && aDate !== bDate) return aDate - bDate;
      if (aDate !== null && bDate === null) return -1;
      if (aDate === null && bDate !== null) return 1;
      return aUpdated - bUpdated;
    }
    if (sort === 'most_gifts') {
      const diff = b.giftsCount - a.giftsCount;
      if (diff !== 0) return diff;
    }
    if (sort === 'highest_money') {
      const diff = b.totalMoneyPaise - a.totalMoneyPaise;
      if (diff !== 0) return diff;
    }

    // Default 'newest' (null dates last, then updatedAt desc)
    if (aDate !== null && bDate !== null && aDate !== bDate) return bDate - aDate;
    if (aDate !== null && bDate === null) return -1;
    if (aDate === null && bDate !== null) return 1;
    return bUpdated - aUpdated;
  });

  const total = formatted.length;
  const skip = (page - 1) * limit;
  const occasions = formatted.slice(skip, skip + limit);

  return {
    occasions,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: skip + occasions.length < total,
    },
  };
}

export async function getOccasionById(userId, id, { page = 1, limit = 20 } = {}) {
  const occasion = await prisma.occasion.findFirst({
    where: { id, userId },
    include: OCCASION_AGG_INCLUDE,
  });

  if (!occasion) {
    throw new AppError('Occasion not found', 404, 'NOT_FOUND');
  }

  const skip = (page - 1) * limit;
  const [gifts, total, moneyGifts] = await Promise.all([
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
    prisma.moneyGift.findMany({
      where: { userId, occasionId: id },
      orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        occasion: true,
        familyProfile: true,
      },
    }),
  ]);

  return {
    occasion: formatOccasion(occasion),
    gifts: gifts.map(serializeGift),
    moneyGifts: moneyGifts.map(serializeMoneyGift),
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
    include: OCCASION_AGG_INCLUDE,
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
    include: OCCASION_AGG_INCLUDE,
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
