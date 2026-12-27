import { requireUser } from "@/lib/api-auth";
import { errorMiddleware, errors } from "@/lib/error";
import { archivePlace, restorePlace } from "@/lib/places";

type Params = { id?: string };

export const POST = errorMiddleware<Params>(async (_req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requireUser({ isSuperAdmin: true });
  return await archivePlace(placeId);
});

/** Bring an archived place back. */
export const DELETE = errorMiddleware<Params>(async (_req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requireUser({ isSuperAdmin: true });
  return await restorePlace(placeId);
});
