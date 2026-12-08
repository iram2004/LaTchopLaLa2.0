-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'CANCELLED';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "confirmed_at" TIMESTAMP(3),
ADD COLUMN     "expires_at" TIMESTAMP(3),
ADD COLUMN     "failure_reason" TEXT,
ADD COLUMN     "phone_number" TEXT,
ADD COLUMN     "scenario" TEXT;

-- CreateIndex
CREATE INDEX "payments_order_id_idx" ON "payments"("order_id");
