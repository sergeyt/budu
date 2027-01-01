import { NextResponse } from "next/server";
import { isPlaceAdmin, isSuperAdmin, requireUser } from "@/lib/api-auth";
import {
  listPlaceBanners,
  toPublicBanner,
  upsertUrlBanner,
} from "@/lib/banners";
import { errorMiddleware, errors } from "@/lib/error";
import { rejectArchived } from "@/lib/places";
import { prisma } from "@/lib/prisma";
import { CreateBanner } from "@/lib/validation";

type Params = { id?: string };

async function requirePlaceAdmin(placeId: string) {
  const { userId } = await requireUser();
  const allowed =
    (await isSuperAdmin(userId)) || (await isPlaceAdmin(userId, placeId));
  if (!allowed) {
    throw errors.forbidden();
  }
}

export const GET = errorMiddleware<Params>(async (_req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requirePlaceAdmin(placeId);
  return await listPlaceBanners(placeId);
});

export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const { id: placeId } = await ctx.params;
  if (!placeId) {
    throw errors.missingParam("placeId");
  }
  await requirePlaceAdmin(placeId);
  await rejectArchived(placeId);
  const parsed = CreateBanner.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("banner", parsed.error.flatten());
  }
  const row = await upsertUrlBanner(prisma, placeId, parsed.data.url);
  return NextResponse.json(toPublicBanner(row), { status: 201 });
});
