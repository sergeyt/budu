-- CreateTable
CREATE TABLE "PlaceAdminInvite" (
    "tokenHash" TEXT NOT NULL,
    "placeId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaceAdminInvite_pkey" PRIMARY KEY ("tokenHash")
);

-- AddForeignKey
ALTER TABLE "PlaceAdminInvite" ADD CONSTRAINT "PlaceAdminInvite_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE CASCADE ON UPDATE CASCADE;
