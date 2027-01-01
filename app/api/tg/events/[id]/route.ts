import { requireManageableEvent } from "@/lib/bot/admin";
import { resolveBannerId } from "@/lib/banners";
import { errorMiddleware, errors } from "@/lib/error";
import { changeEvent } from "@/lib/eventAdmin";
import { prisma } from "@/lib/prisma";
import { requireTelegramInitData } from "@/lib/tg-api-auth";
import { loadTgEvent } from "@/lib/tgEvent";
import { UpdateEvent } from "@/lib/validation";

type Params = { id?: string };

const EditEvent = UpdateEvent.pick({
  title: true,
  description: true,
  start_at: true,
  capacity: true,
  banner_id: true,
  banner_url: true,
});

/** Mini App: event details, participants, and the viewer's own status. */
export const GET = errorMiddleware<Params>(async (req, ctx) => {
  const { user } = requireTelegramInitData(req);
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  return await loadTgEvent(id, user?.id);
});

/** Mini App: an admin of the event's place edits it. */
export const PATCH = errorMiddleware<Params>(async (req, ctx) => {
  const { user } = requireTelegramInitData(req);
  if (!user) {
    throw errors.unauthorized();
  }
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  await requireManageableEvent(user.id, id);
  const parsed = EditEvent.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("event", parsed.error.flatten());
  }
  const event = await prisma.event.findUnique({
    where: { id },
    select: { place_id: true },
  });
  if (!event) {
    throw errors.eventNotFound();
  }
  const { banner_id: bannerId, banner_url: bannerUrl, ...rest } = parsed.data;
  const resolved = await resolveBannerId(event.place_id, {
    banner_id: bannerId,
    banner_url: bannerUrl,
  });
  await changeEvent(req, id, {
    ...rest,
    ...(resolved !== undefined && { banner_id: resolved }),
  });
  return await loadTgEvent(id, user.id);
});
