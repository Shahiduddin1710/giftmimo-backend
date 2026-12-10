-- CreateTable
CREATE TABLE "MoneyGift" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "senderName" TEXT NOT NULL,
    "relationship" TEXT,
    "notes" TEXT,
    "receivedDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "occasionId" TEXT,
    "familyProfileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MoneyGift_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MoneyGift_userId_receivedDate_idx" ON "MoneyGift"("userId", "receivedDate" DESC);

-- CreateIndex
CREATE INDEX "MoneyGift_userId_familyProfileId_receivedDate_idx" ON "MoneyGift"("userId", "familyProfileId", "receivedDate" DESC);

-- CreateIndex
CREATE INDEX "MoneyGift_userId_occasionId_receivedDate_idx" ON "MoneyGift"("userId", "occasionId", "receivedDate" DESC);

-- CreateIndex
CREATE INDEX "MoneyGift_userId_senderName_idx" ON "MoneyGift"("userId", "senderName");

-- AddForeignKey
ALTER TABLE "MoneyGift" ADD CONSTRAINT "MoneyGift_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyGift" ADD CONSTRAINT "MoneyGift_occasionId_fkey" FOREIGN KEY ("occasionId") REFERENCES "Occasion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoneyGift" ADD CONSTRAINT "MoneyGift_familyProfileId_fkey" FOREIGN KEY ("familyProfileId") REFERENCES "FamilyProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
