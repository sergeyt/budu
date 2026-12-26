import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/api-auth";
import { UpdatePlace } from "@/lib/validation";
import { errorMiddleware, errors } from "@/lib/error";
import { hasUpcomingEvents, rejectTakenName } from "@/lib/places";
import { isValidIanaZone } from "@/lib/templates";

type Params = { id?: string };

export const GET = errorMiddleware<Params>(async (_req, ctx) => {
  await requireUser();
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const place = await prisma.place.findUnique({
    where: { id: placeId },
    include: { admins: { include: { user: true } }, events: true },
  });
  if (!place) {
    throw errors.placeNotFound();
  }
  return place;
});

export const PATCH = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requireUser({ isSuperAdmin: true });
  const body = await req.json();
  const parsed = UpdatePlace.safeParse(body);
  if (!parsed.success) {
    throw errors.invalidPayload("place", parsed.error.flatten());
  }
  if (parsed.data.timezone && !isValidIanaZone(parsed.data.timezone)) {
    throw errors.invalidTimezone(parsed.data.timezone);
  }
  const existing = await prisma.place.findUnique({
    where: { id: placeId },
    select: { timezone: true },
  });
  if (!existing) {
    throw errors.placeNotFound();
  }
  if (
    parsed.data.timezone &&
    parsed.data.timezone !== existing.timezone &&
    (await hasUpcomingEvents(placeId))
  ) {
    throw errors.timezoneLocked();
  }
  return await rejectTakenName(
    prisma.place.update({ where: { id: placeId }, data: parsed.data }),
  );
});
