import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isSuperAdmin, isPlaceAdmin } from "@/lib/api-auth";
import { AddPlaceAdmin } from "@/lib/validation";
import { errorMiddleware, errors } from "@/lib/error";
import { rejectArchived } from "@/lib/places";

type Params = { id?: string };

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
  await rejectArchived(placeId);
  const body = await req.json();
  const parsed = AddPlaceAdmin.safeParse(body);
  if (!parsed.success) {
    throw errors.invalidPayload("admin", parsed.error.flatten());
  }
  const user = await prisma.user.findUnique({
    where: { email: parsed.data.user_email },
  });
  if (!user) {
    throw errors.userNotFound();
  }
  const admin = await prisma.placeAdmin.upsert({
    where: { user_id_place_id: { user_id: user.id, place_id: placeId } },
    create: { user_id: user.id, place_id: placeId },
    update: {},
  });
  return NextResponse.json(admin, { status: 201 });
});
