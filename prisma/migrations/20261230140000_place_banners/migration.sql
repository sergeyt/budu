-- CreateEnum
CREATE TYPE "banner_kind" AS ENUM ('URL', 'TELEGRAM');

-- CreateTable
CREATE TABLE "place_banners" (
    "id" TEXT NOT NULL,
    "place_id" TEXT NOT NULL,
    "kind" "banner_kind" NOT NULL,
    "value" TEXT NOT NULL,
    "file_unique_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "place_banners_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "place_banners_place_id_kind_value_key" ON "place_banners"("place_id", "kind", "value");

-- CreateIndex
CREATE INDEX "place_banners_place_id_file_unique_id_idx" ON "place_banners"("place_id", "file_unique_id");

-- CreateIndex
CREATE INDEX "place_banners_place_id_created_at_idx" ON "place_banners"("place_id", "created_at");

-- AddForeignKey
ALTER TABLE "place_banners" ADD CONSTRAINT "place_banners_place_id_fkey" FOREIGN KEY ("place_id") REFERENCES "places"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "events" ADD COLUMN "banner_id" TEXT;

-- AlterTable
ALTER TABLE "event_templates" ADD COLUMN "banner_id" TEXT;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_banner_id_fkey" FOREIGN KEY ("banner_id") REFERENCES "place_banners"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_templates" ADD CONSTRAINT "event_templates_banner_id_fkey" FOREIGN KEY ("banner_id") REFERENCES "place_banners"("id") ON DELETE SET NULL ON UPDATE CASCADE;
