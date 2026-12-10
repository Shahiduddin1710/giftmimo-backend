import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';

function formatProfile(profile) {
  return {
    id: profile.id,
    name: profile.name,
    type: profile.type,
    giftsCount: profile._count?.gifts ?? 0,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export async function listFamilyProfiles(userId) {
  const profiles = await prisma.familyProfile.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'asc' }],
    include: {
      _count: { select: { gifts: true } },
    },
  });

  return profiles.map(formatProfile);
}

export async function createFamilyProfile(userId, { name, type }) {
  const existing = await prisma.familyProfile.findFirst({
    where: {
      userId,
      name: { equals: name, mode: 'insensitive' },
    },
  });

  if (existing) {
    throw new AppError('A family profile with this name already exists', 409, 'DUPLICATE_PROFILE');
  }

  const created = await prisma.familyProfile.create({
    data: { userId, name, type },
    include: { _count: { select: { gifts: true } } },
  });

  return formatProfile(created);
}

export async function updateFamilyProfile(userId, id, data) {
  const existing = await prisma.familyProfile.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    throw new AppError('Family profile not found', 404, 'NOT_FOUND');
  }

  if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
    const duplicate = await prisma.familyProfile.findFirst({
      where: {
        userId,
        id: { not: id },
        name: { equals: data.name, mode: 'insensitive' },
      },
    });
    if (duplicate) {
      throw new AppError('A family profile with this name already exists', 409, 'DUPLICATE_PROFILE');
    }
  }

  const updated = await prisma.familyProfile.update({
    where: { id },
    data,
    include: { _count: { select: { gifts: true } } },
  });

  return formatProfile(updated);
}

export async function deleteFamilyProfile(userId, id) {
  const existing = await prisma.familyProfile.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    throw new AppError('Family profile not found', 404, 'NOT_FOUND');
  }

  await prisma.familyProfile.delete({ where: { id } });
}
