-- DropIndex
DROP INDEX "PasswordResetToken_tokenHash_key";

-- DropIndex
DROP INDEX "PasswordResetToken_userId_idx";

-- AlterTable
ALTER TABLE "PasswordResetToken" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "invalidatedAt" TIMESTAMP(3),
ADD COLUMN     "resetAuthExpiresAt" TIMESTAMP(3),
ADD COLUMN     "resetAuthHash" TEXT,
ADD COLUMN     "resetAuthUsedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_resetAuthHash_key" ON "PasswordResetToken"("resetAuthHash");

-- CreateIndex
CREATE INDEX "PasswordResetToken_userId_createdAt_idx" ON "PasswordResetToken"("userId", "createdAt" DESC);
