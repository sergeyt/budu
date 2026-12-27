-- A template can now run on several weekdays. Existing rows keep their day.
ALTER TABLE "EventTemplate" ADD COLUMN "daysOfWeek" INTEGER[];
UPDATE "EventTemplate" SET "daysOfWeek" = ARRAY["dayOfWeek"];
ALTER TABLE "EventTemplate" DROP COLUMN "dayOfWeek";

-- Interface language chosen in settings; NULL = not chosen.
ALTER TABLE "User" ADD COLUMN "locale" TEXT;
