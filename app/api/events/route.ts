import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser, isPlaceAdmin, isSuperAdmin } from "@/lib/api-auth";
import { CreateEvent } from "@/lib/validation";
import { toDateTime } from "@/lib/util";
import { errorMiddleware, errors } from "@/lib/error";
import { lockActivePlace } from "@/lib/places";
import { rejectBookedEventTime } from "@/lib/eventTime";

export const POST = errorMiddleware(async (req) => {
  const { userId } = await requireUser();
  const body = await req.json();
  const parsed = CreateEvent.safeParse(body);
  if (!parsed.success) {
    throw errors.invalidPayload("event", parsed.error.flatten());
  }
  const { place_id: placeId } = parsed.data;
  const allowed =
    (await isSuperAdmin(userId)) || (await isPlaceAdmin(userId, placeId));
  if (!allowed) {
    throw errors.forbidden();
  }
  const startDate = toDateTime(parsed.data.start_at);
  if (!startDate.isValid) {
    throw errors.invalidStartAt();
  }
  const event = await prisma.$transaction(async (tx) => {
    await lockActivePlace(tx, placeId);
    const created = await tx.event.create({
      data: { ...parsed.data, start_at: startDate.toJSDate() },
    });
    await rejectBookedEventTime(tx, created);
    return created;
  });
  return NextResponse.json(event, { status: 201 });
});
