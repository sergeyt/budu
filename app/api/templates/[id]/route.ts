import { prisma } from "@/lib/prisma";
import { isPlaceAdmin, isSuperAdmin, requireUser } from "@/lib/api-auth";
import { resolveBannerId, toPublicBanner } from "@/lib/banners";
import { UpdateEventTemplate } from "@/lib/validation";
import { errorMiddleware, errors } from "@/lib/error";
import { carryBannerToEvents, refreshLater } from "@/lib/eventAdmin";
import { lockActivePlace, rejectArchived } from "@/lib/places";
import { localTimeToDate } from "@/lib/templates";

type Params = { id?: string };

async function loadAndAuthorize(templateId: string, userId: string) {
  const tpl = await prisma.eventTemplate.findUnique({
    where: { id: templateId },
  });
  if (!tpl) {
    throw errors.templateNotFound();
  }
  const allowed =
    (await isSuperAdmin(userId)) || (await isPlaceAdmin(userId, tpl.place_id));
  if (!allowed) {
    throw errors.forbidden();
  }
  return tpl;
}

export const GET = errorMiddleware<Params>(async (_req, ctx) => {
  const { userId } = await requireUser();
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  return await loadAndAuthorize(id, userId);
});

export const PATCH = errorMiddleware<Params>(async (req, ctx) => {
  const { userId } = await requireUser();
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  const { place_id: placeId } = await loadAndAuthorize(id, userId);

  const body = await req.json();
  const parsed = UpdateEventTemplate.safeParse(body);
  if (!parsed.success) {
    throw errors.invalidPayload("template", parsed.error.flatten());
  }
  const d = parsed.data;
  const bannerId = await resolveBannerId(placeId, {
    banner_id: d.banner_id,
    banner_url: d.banner_url,
  });
  let eventIds: string[] = [];
  const updated = await prisma.$transaction(async (tx) => {
    await lockActivePlace(tx, placeId);
    if (bannerId !== undefined) {
      eventIds = await carryBannerToEvents(tx, id, bannerId);
    }
    return await tx.eventTemplate.update({
      where: { id },
      include: { banner: { select: { id: true, kind: true, value: true } } },
      data: {
        ...(d.title !== undefined && { title: d.title }),
        ...(d.description !== undefined && { description: d.description }),
        ...(d.info_url !== undefined && { info_url: d.info_url }),
        ...(d.days_of_week !== undefined && { days_of_week: d.days_of_week }),
        ...(d.local_time !== undefined && {
          local_time: localTimeToDate(d.local_time),
        }),
        ...(d.duration_minutes !== undefined && {
          duration_minutes: d.duration_minutes,
        }),
        ...(d.capacity !== undefined && { capacity: d.capacity }),
        ...(d.reserve_capacity !== undefined && {
          reserve_capacity: d.reserve_capacity,
        }),
        ...(d.announce_offset_minutes !== undefined && {
          announce_offset_minutes: d.announce_offset_minutes,
        }),
        ...(d.enabled !== undefined && { enabled: d.enabled }),
        ...(bannerId !== undefined && { banner_id: bannerId }),
      },
    });
  });
  refreshLater(eventIds);
  const { banner, ...rest } = updated;
  return { ...rest, banner: banner ? toPublicBanner(banner) : null };
});

export const DELETE = errorMiddleware<Params>(async (_req, ctx) => {
  const { userId } = await requireUser();
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  const { place_id: placeId } = await loadAndAuthorize(id, userId);
  await rejectArchived(placeId);
  await prisma.eventTemplate.delete({ where: { id } });
  return { ok: true, deleted: id };
});
