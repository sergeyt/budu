import { requireUser } from "@/lib/api-auth";
import { errorMiddleware, errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";
import { UnlinkChannel } from "@/lib/validation";

type Params = { id?: string };

/** Stop posting to one of the place's chats. Super-admins only for now. */
export const DELETE = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requireUser({ isSuperAdmin: true });
  const parsed = UnlinkChannel.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("channel", parsed.error.flatten());
  }
  const { count } = await prisma.placeNotificationChannel.deleteMany({
    where: { id: parsed.data.channel_id, place_id: placeId },
  });
  return { removed: count > 0 };
});
