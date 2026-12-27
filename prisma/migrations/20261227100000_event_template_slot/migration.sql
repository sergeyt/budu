-- AlterTable
ALTER TABLE "Event" ADD COLUMN "templateSlot" TIMESTAMP(3);

-- Existing events still are where their template put them.
UPDATE "Event" SET "templateSlot" = "startAt" WHERE "templateId" IS NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Event_templateId_templateSlot_key" ON "Event"("templateId", "templateSlot");
