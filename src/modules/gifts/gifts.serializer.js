import { getSignedGiftImageUrls } from '../../services/image.service.js';

export function serializeGift(gift) {
  const { imageUrl, thumbnailUrl } = getSignedGiftImageUrls(
    gift.imagePublicId,
    gift.imageVersion
  );

  return {
    id: gift.id,
    title: gift.title,
    notes: gift.notes,
    category: gift.category,
    receivedDate: gift.receivedDate,
    imageUrl,
    thumbnailUrl,
    imageWidth: gift.imageWidth,
    imageHeight: gift.imageHeight,
    sender: gift.sender
      ? {
          id: gift.sender.id,
          name: gift.sender.name,
          relationship: gift.sender.relationship,
        }
      : null,
    occasion: gift.occasion
      ? {
          id: gift.occasion.id,
          name: gift.occasion.name,
          date: gift.occasion.date,
          icon: gift.occasion.icon,
        }
      : null,
    familyProfile: gift.familyProfile
      ? {
          id: gift.familyProfile.id,
          name: gift.familyProfile.name,
          type: gift.familyProfile.type,
        }
      : null,
    createdAt: gift.createdAt,
    updatedAt: gift.updatedAt,
  };
}
