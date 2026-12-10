import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { serializeMoneyGift } from './money.serializer.js';

const MONEY_INCLUDE = {
  occasion: true,
  familyProfile: true,
};

async function resolveFamilyProfileId(tx, userId, { familyProfileId, recipientName }) {
  if (familyProfileId !== undefined) {
    if (familyProfileId === null && !recipientName) return null;
    if (familyProfileId) {
      const profile = await tx.familyProfile.findFirst({
        where: { id: familyProfileId, userId },
        select: { id: true },
      });
      if (!profile) {
        throw new AppError('Selected family profile was not found', 404, 'PROFILE_NOT_FOUND');
      }
      return profile.id;
    }
  }

  if (recipientName === undefined) return undefined;
  if (recipientName === null) return null;

  const existingByName = await tx.familyProfile.findFirst({
    where: {
      userId,
      name: { equals: recipientName, mode: 'insensitive' },
    },
    select: { id: true },
  });
  if (existingByName) return existingByName.id;

  const created = await tx.familyProfile.create({
    data: {
      userId,
      name: recipientName,
      type: 'CHILD',
    },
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

function buildMoneyWhere(userId, query = {}) {
  const { q, familyProfileId, occasionId, senderName, fromDate, toDate } = query;

  let profileFilter = {};
  if (familyProfileId === 'unassigned') {
    profileFilter = { familyProfileId: null };
  } else if (familyProfileId) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(familyProfileId)) {
      throw new AppError('Invalid family profile ID', 400, 'VALIDATION_ERROR');
    }
    profileFilter = { familyProfileId };
  }

  return {
    userId,
    ...profileFilter,
    ...(occasionId ? { occasionId } : {}),
    ...(senderName ? { senderName: { equals: senderName, mode: 'insensitive' } } : {}),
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
            { senderName: { contains: q, mode: 'insensitive' } },
            { relationship: { contains: q, mode: 'insensitive' } },
            { notes: { contains: q, mode: 'insensitive' } },
            { occasion: { name: { contains: q, mode: 'insensitive' } } },
            { familyProfile: { name: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
}

export async function getMoneySummary(userId, query = {}) {
  const filteredWhere = buildMoneyWhere(userId, query);
  const hasFilters = Boolean(
    query.q ||
      query.familyProfileId ||
      query.occasionId ||
      query.senderName ||
      query.fromDate ||
      query.toDate
  );

  const [overallAgg, filteredAgg, groupedByProfile, profiles, recentMoneySenders, giftSenders] =
    await Promise.all([
      prisma.moneyGift.aggregate({
        where: { userId },
        _sum: { amountPaise: true },
        _count: { _all: true },
      }),
      hasFilters
        ? prisma.moneyGift.aggregate({
            where: filteredWhere,
            _sum: { amountPaise: true },
            _count: { _all: true },
          })
        : Promise.resolve(null),
      prisma.moneyGift.groupBy({
        by: ['familyProfileId'],
        where: { userId },
        _sum: { amountPaise: true },
        _count: { _all: true },
      }),
      prisma.familyProfile.findMany({
        where: { userId },
        select: { id: true, name: true, type: true },
        orderBy: [{ createdAt: 'asc' }],
      }),
      prisma.moneyGift.findMany({
        where: { userId },
        orderBy: [{ receivedDate: 'desc' }, { createdAt: 'desc' }],
        take: 30,
        select: { senderName: true, relationship: true },
      }),
      prisma.giftSender.findMany({
        where: { userId },
        orderBy: [{ updatedAt: 'desc' }],
        take: 15,
        select: { name: true, relationship: true },
      }),
    ]);

  const profileMap = new Map(profiles.map((p) => [p.id, p]));
  const totalsMap = new Map(
    groupedByProfile.map((row) => [
      row.familyProfileId ?? '__unassigned__',
      {
        totalPaise: Number(row._sum.amountPaise ?? 0),
        count: row._count._all,
      },
    ])
  );

  // Include every family profile (even ₹0) plus any unassigned total if present
  const byRecipient = profiles.map((p) => {
    const stats = totalsMap.get(p.id) ?? { totalPaise: 0, count: 0 };
    return {
      familyProfileId: p.id,
      name: p.name,
      type: p.type,
      totalPaise: stats.totalPaise,
      count: stats.count,
    };
  });

  const unassignedStats = totalsMap.get('__unassigned__');
  if (unassignedStats && unassignedStats.count > 0) {
    byRecipient.push({
      familyProfileId: null,
      name: 'Other / Unassigned',
      type: null,
      totalPaise: unassignedStats.totalPaise,
      count: unassignedStats.count,
    });
  }

  byRecipient.sort((a, b) => b.totalPaise - a.totalPaise || a.name.localeCompare(b.name));

  // Merge unique recent sender suggestions for quick autofill
  const senderSeen = new Set();
  const recentSenders = [];
  for (const entry of [
    ...recentMoneySenders.map((r) => ({ name: r.senderName, relationship: r.relationship })),
    ...giftSenders.map((s) => ({ name: s.name, relationship: s.relationship })),
  ]) {
    const key = entry.name.trim().toLowerCase();
    if (!key || senderSeen.has(key)) continue;
    senderSeen.add(key);
    recentSenders.push({
      name: entry.name.trim(),
      relationship: entry.relationship ?? null,
    });
    if (recentSenders.length >= 12) break;
  }

  const totalPaise = Number(overallAgg._sum.amountPaise ?? 0);
  const totalCount = overallAgg._count._all;

  return {
    totalPaise,
    totalCount,
    filteredTotalPaise: filteredAgg ? Number(filteredAgg._sum.amountPaise ?? 0) : totalPaise,
    filteredCount: filteredAgg ? filteredAgg._count._all : totalCount,
    byRecipient,
    recentSenders,
  };
}

export async function listMoneyGifts(userId, query) {
  const { page = 1, limit = 20, sort = 'newest' } = query;
  const where = buildMoneyWhere(userId, query);

  let orderBy;
  if (sort === 'oldest') {
    orderBy = [{ receivedDate: 'asc' }, { createdAt: 'asc' }];
  } else if (sort === 'amount_desc') {
    orderBy = [{ amountPaise: 'desc' }, { receivedDate: 'desc' }];
  } else if (sort === 'amount_asc') {
    orderBy = [{ amountPaise: 'asc' }, { receivedDate: 'desc' }];
  } else {
    orderBy = [{ receivedDate: 'desc' }, { createdAt: 'desc' }];
  }

  const skip = (page - 1) * limit;
  const [records, total] = await Promise.all([
    prisma.moneyGift.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      include: MONEY_INCLUDE,
    }),
    prisma.moneyGift.count({ where }),
  ]);

  return {
    items: records.map(serializeMoneyGift),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: skip + records.length < total,
    },
  };
}

export async function getMoneyGiftById(userId, id) {
  const record = await prisma.moneyGift.findFirst({
    where: { id, userId },
    include: MONEY_INCLUDE,
  });

  if (!record) {
    throw new AppError('Money record not found', 404, 'NOT_FOUND');
  }

  return serializeMoneyGift(record);
}

export async function createMoneyGift(userId, data) {
  const created = await prisma.$transaction(async (tx) => {
    const receivedDate = data.receivedDate ?? new Date();
    const familyProfileId = await resolveFamilyProfileId(tx, userId, {
      familyProfileId: data.familyProfileId,
      recipientName: data.recipientName,
    });
    const occasionId = await resolveOccasionId(tx, userId, {
      occasionId: data.occasionId,
      occasionName: data.occasionName,
      receivedDate,
    });

    return tx.moneyGift.create({
      data: {
        userId,
        amountPaise: data.amountPaise,
        senderName: data.senderName,
        relationship: data.relationship ?? null,
        notes: data.notes ?? null,
        receivedDate,
        familyProfileId: familyProfileId ?? null,
        occasionId: occasionId ?? null,
      },
      include: MONEY_INCLUDE,
    });
  });

  return serializeMoneyGift(created);
}

export async function updateMoneyGift(userId, id, data) {
  const existing = await prisma.moneyGift.findFirst({
    where: { id, userId },
  });

  if (!existing) {
    throw new AppError('Money record not found', 404, 'NOT_FOUND');
  }

  const updated = await prisma.$transaction(async (tx) => {
    const familyProfileId = await resolveFamilyProfileId(tx, userId, {
      familyProfileId: data.familyProfileId,
      recipientName: data.recipientName,
    });
    const occasionId = await resolveOccasionId(tx, userId, {
      occasionId: data.occasionId,
      occasionName: data.occasionName,
      receivedDate: data.receivedDate ?? existing.receivedDate,
    });

    return tx.moneyGift.update({
      where: { id },
      data: {
        ...(data.amountPaise !== undefined ? { amountPaise: data.amountPaise } : {}),
        ...(data.senderName !== undefined ? { senderName: data.senderName } : {}),
        ...(data.relationship !== undefined ? { relationship: data.relationship } : {}),
        ...(data.notes !== undefined ? { notes: data.notes } : {}),
        ...(data.receivedDate !== undefined ? { receivedDate: data.receivedDate } : {}),
        ...(familyProfileId !== undefined ? { familyProfileId } : {}),
        ...(occasionId !== undefined ? { occasionId } : {}),
      },
      include: MONEY_INCLUDE,
    });
  });

  return serializeMoneyGift(updated);
}

export async function deleteMoneyGift(userId, id) {
  const existing = await prisma.moneyGift.findFirst({
    where: { id, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new AppError('Money record not found', 404, 'NOT_FOUND');
  }

  await prisma.moneyGift.delete({ where: { id } });
}
