import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";
import { errorMiddleware, errors } from "@/lib/error";
import { fetchParticipants } from "@/lib/participants";
import { cancelAndNotify, registerAndNotify } from "@/lib/registrationFlow";

type Params = { id?: string };

export const POST = errorMiddleware<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const { userId } = await requireUser();

  const outcome = await registerAndNotify(req, eventId, userId);
  if (outcome.already_registered) {
    throw errors.alreadyRegistered();
  }

  const regs = await fetchParticipants(eventId);
  return NextResponse.json(
    { ok: true, status: outcome.status, regs },
    { status: 201 },
  );
});

export const DELETE = errorMiddleware<Params>(async (req, ctx) => {
  const { id: eventId } = await ctx.params;
  if (!eventId) {
    throw errors.missingParam("eventId");
  }
  const { userId } = await requireUser();

  const { unregistered, promoted_user_id: promotedUserId } =
    await cancelAndNotify(req, eventId, userId);

  const regs = await fetchParticipants(eventId);
  return {
    ok: true,
    unregistered,
    promoted: promotedUserId !== null,
    regs,
  };
});
