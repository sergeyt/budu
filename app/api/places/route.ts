import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/api-auth";
import { CreatePlace } from "@/lib/validation";
import { errorMiddleware, errors } from "@/lib/error";
import { rejectTakenName } from "@/lib/places";
import { isValidIanaZone } from "@/lib/templates";

export const GET = errorMiddleware(async () => {
  const places = await prisma.place.findMany({
    where: { archived_at: null },
    orderBy: { name: "asc" },
  });
  return places;
});

export const POST = errorMiddleware(async (req) => {
  await requireUser({ isSuperAdmin: true });
  const body = await req.json();
  const parsed = CreatePlace.safeParse(body);
  if (!parsed.success) {
    throw errors.invalidPayload("place", parsed.error.flatten());
  }
  if (!isValidIanaZone(parsed.data.timezone)) {
    throw errors.invalidTimezone(parsed.data.timezone);
  }
  const place = await rejectTakenName(
    prisma.place.create({ data: parsed.data }),
  );
  return NextResponse.json(place, { status: 201 });
});
