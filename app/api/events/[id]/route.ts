import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isPlaceAdmin, isSuperAdmin } from "@/lib/api-auth";
import { resolveBannerId } from "@/lib/banners";
import { UpdateEvent } from "@/lib/validation";
import { errorMiddleware, errors } from "@/lib/error";
import { getEventDetailForPlace } from "@/lib/calendar";
import { changeEvent } from "@/lib/eventAdmin";

type Params = { id?: string };

export const GET = errorMiddleware<Params>(async (_req, ctx) => {
  const { userId } = await requireUser();
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { place_id: true },
  });
  if (!event) {
    throw errors.eventNotFound();
  }
  const allowed =
    (await isSuperAdmin(userId)) ||
    (await isPlaceAdmin(userId, event.place_id));
  if (!allowed) {
    throw errors.forbidden();
  }
  return await getEventDetailForPlace({
    placeId: event.place_id,
    eventId,
    includeCancelled: true,
  });
});

export const PATCH = errorMiddleware<Params>(async (req, ctx) => {
  const { userId } = await requireUser();
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }

  const existing = await prisma.event.findUnique({ where: { id: eventId } });
  if (!existing) {
    throw errors.eventNotFound();
  }
  const allowed =
    (await isSuperAdmin(userId)) ||
    (await isPlaceAdmin(userId, existing.place_id));
  if (!allowed) {
    throw errors.forbidden();
  }
  if (existing.status === "CANCELLED") {
    throw errors.eventCancelled();
  }

  const body = await req.json();
  const parsed = UpdateEvent.safeParse(body);
  if (!parsed.success) {
    throw errors.invalidPayload("event", parsed.error.flatten());
  }
  const { banner_id: bannerId, banner_url: bannerUrl, ...rest } = parsed.data;
  const resolved = await resolveBannerId(existing.place_id, {
    banner_id: bannerId,
    banner_url: bannerUrl,
  });

  return NextResponse.json(
    await changeEvent(req, eventId, {
      ...rest,
      ...(resolved !== undefined && { banner_id: resolved }),
    }),
  );
});
