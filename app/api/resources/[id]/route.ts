import { requirePlaceManager } from "@/lib/api-auth";
import { updateResource } from "@/lib/bookingAdmin";
import { errorMiddleware, errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";
import { UpdateResource } from "@/lib/validation";

type Params = { id?: string };

export const PATCH = errorMiddleware<Params>(async (req, ctx) => {
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  const resource = await prisma.resource.findUnique({
    where: { id },
    select: { place_id: true },
  });
  if (!resource) {
    throw errors.resourceNotFound();
  }
  await requirePlaceManager(resource.place_id);
  const parsed = UpdateResource.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("resource", parsed.error.flatten());
  }
  return await updateResource(id, parsed.data);
});
