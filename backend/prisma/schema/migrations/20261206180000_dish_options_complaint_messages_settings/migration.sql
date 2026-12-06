-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('ONLINE', 'CASH');

-- DropIndex
DROP INDEX "cart_items_cart_id_dish_id_key";

-- AlterTable
ALTER TABLE "deliveries" ADD COLUMN     "code_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "courier_lat" DOUBLE PRECISION,
ADD COLUMN     "courier_lng" DOUBLE PRECISION,
ADD COLUMN     "location_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "cart_items" ADD COLUMN     "option_ids" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "options_key" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "delivery_address" TEXT,
ADD COLUMN     "payment_method" "PaymentMethod" NOT NULL DEFAULT 'ONLINE';

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "options" JSONB;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "zone" TEXT;

-- CreateTable
CREATE TABLE "complaint_messages" (
    "id" UUID NOT NULL,
    "complaint_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "complaint_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dish_options" (
    "id" UUID NOT NULL,
    "dish_id" UUID NOT NULL,
    "group_name" TEXT NOT NULL DEFAULT 'Options',
    "name" TEXT NOT NULL,
    "price_delta" INTEGER NOT NULL DEFAULT 0,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dish_options_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "complaint_messages_complaint_id_idx" ON "complaint_messages"("complaint_id");

-- CreateIndex
CREATE UNIQUE INDEX "settings_key_key" ON "settings"("key");

-- CreateIndex
CREATE INDEX "dish_options_dish_id_idx" ON "dish_options"("dish_id");

-- CreateIndex
CREATE INDEX "complaints_author_id_idx" ON "complaints"("author_id");

-- CreateIndex
CREATE UNIQUE INDEX "cart_items_cart_id_dish_id_options_key_key" ON "cart_items"("cart_id", "dish_id", "options_key");

-- AddForeignKey
ALTER TABLE "complaint_messages" ADD CONSTRAINT "complaint_messages_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "complaints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaint_messages" ADD CONSTRAINT "complaint_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dish_options" ADD CONSTRAINT "dish_options_dish_id_fkey" FOREIGN KEY ("dish_id") REFERENCES "dishes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

