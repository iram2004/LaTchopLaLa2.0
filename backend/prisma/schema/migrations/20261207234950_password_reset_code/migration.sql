-- AlterTable
ALTER TABLE "password_reset_tokens" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "code_expires_at" TIMESTAMP(3),
ADD COLUMN     "code_hash" TEXT;
