import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/api-auth";
import { DeletePlace, UpdatePlace } from "@/lib/validation";
import { errorMiddleware, errors } from "@/lib/error";
import { deletePlace, hasUpcoming, rejectTakenName } from "@/lib/places";
import { isValidIanaZone } from "@/lib/templates";

type Params = { id?: string };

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
    (await hasUpcoming(placeId))
  ) {
    throw errors.timezoneLocked();
  }
  return await rejectTakenName(
    prisma.place.update({ where: { id: placeId }, data: parsed.data }),
  );
});

export const DELETE = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requireUser({ isSuperAdmin: true });
  const parsed = DeletePlace.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("place", parsed.error.flatten());
  }
  await deletePlace(placeId, parsed.data.confirm_name);
  return { ok: true };
});
