export function serializeMoneyGift(record) {
  return {
    id: record.id,
    amountPaise: record.amountPaise,
    senderName: record.senderName,
    relationship: record.relationship,
    notes: record.notes,
    receivedDate: record.receivedDate,
    occasion: record.occasion
      ? {
          id: record.occasion.id,
          name: record.occasion.name,
          date: record.occasion.date,
          icon: record.occasion.icon,
        }
      : null,
    familyProfile: record.familyProfile
      ? {
          id: record.familyProfile.id,
          name: record.familyProfile.name,
          type: record.familyProfile.type,
        }
      : null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}
