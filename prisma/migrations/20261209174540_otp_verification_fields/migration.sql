-- DropIndex
DROP INDEX "EmailVerificationToken_tokenHash_key";

-- DropIndex
DROP INDEX "EmailVerificationToken_userId_idx";

-- AlterTable
ALTER TABLE "EmailVerificationToken" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "invalidatedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "EmailVerificationToken_userId_createdAt_idx" ON "EmailVerificationToken"("userId", "createdAt" DESC);
