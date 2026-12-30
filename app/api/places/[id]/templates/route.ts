import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isPlaceAdmin, isSuperAdmin, requireUser } from "@/lib/api-auth";
import { CreateEventTemplate } from "@/lib/validation";
import { errorMiddleware, errors } from "@/lib/error";
import { resolveBannerId, toPublicBanner } from "@/lib/banners";
import { lockActivePlace } from "@/lib/places";
import { localTimeToDate } from "@/lib/templates";

type Params = { id?: string };

export const GET = errorMiddleware<Params>(async (_req, ctx) => {
  const { userId } = await requireUser();
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const allowed =
    (await isSuperAdmin(userId)) || (await isPlaceAdmin(userId, placeId));
  if (!allowed) {
    throw errors.forbidden();
  }
  const rows = await prisma.eventTemplate.findMany({
    where: { place_id: placeId },
    include: { banner: { select: { id: true, kind: true, value: true } } },
    orderBy: [
      { enabled: "desc" },
      { days_of_week: "asc" },
      { local_time: "asc" },
    ],
  });
  return rows.map(({ banner, ...rest }) => ({
    ...rest,
    banner: banner ? toPublicBanner(banner) : null,
  }));
});

export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const { userId } = await requireUser();
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  const allowed =
    (await isSuperAdmin(userId)) || (await isPlaceAdmin(userId, placeId));
  if (!allowed) {
    throw errors.forbidden();
  }

  const body = await req.json();
  const parsed = CreateEventTemplate.safeParse(body);
  if (!parsed.success) {
    throw errors.invalidPayload("template", parsed.error.flatten());
  }
  const place = await prisma.place.findUnique({ where: { id: placeId } });
  if (!place) {
    throw errors.placeNotFound();
  }

  const data = parsed.data;
  const bannerId = await resolveBannerId(placeId, {
    banner_id: data.banner_id,
    banner_url: data.banner_url,
  });
  const tpl = await prisma.$transaction(async (tx) => {
    await lockActivePlace(tx, placeId);
    return await tx.eventTemplate.create({
      data: {
        place_id: placeId,
        title: data.title,
        description: data.description ?? null,
        info_url: data.info_url ?? null,
        ...(bannerId && { banner_id: bannerId }),
        days_of_week: data.days_of_week,
        local_time: localTimeToDate(data.local_time),
        duration_minutes: data.duration_minutes ?? null,
        capacity: data.capacity ?? null,
        reserve_capacity: data.reserve_capacity ?? null,
        announce_offset_minutes: data.announce_offset_minutes ?? 1440,
        enabled: data.enabled ?? true,
      },
    });
  });
  return NextResponse.json(tpl, { status: 201 });
});
