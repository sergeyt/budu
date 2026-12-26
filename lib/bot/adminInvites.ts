import { createHash, randomBytes } from "node:crypto";
import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { findOrCreateTelegramUser } from "@/lib/bot/users";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

const TTL_MS = 24 * 60 * 60 * 1000;

/** Only the hash is stored, so a database leak gives no usable links. */
const hashOf = (token: string) =>
  createHash("sha256").update(token).digest("hex");

/** Single-use token that makes whoever opens it an admin of the place. */
export async function createAdminInvite(
  telegramUserId: number,
  placeId: string,
): Promise<{ token: string }> {
  if (!(await isTelegramUserPlaceAdmin(telegramUserId, placeId))) {
    throw errors.forbidden();
  }
  const token = randomBytes(16).toString("base64url");
  await prisma.placeAdminInvite.create({
    data: {
      tokenHash: hashOf(token),
      placeId,
      expiresAt: new Date(Date.now() + TTL_MS),
    },
  });
  return { token };
}

export async function acceptAdminInvite(input: {
  token: string;
  telegramUserId: number;
  username?: string;
  firstName?: string;
}): Promise<{ placeName: string; alreadyAdmin: boolean }> {
  const { telegramUserId } = input;
  const invite = await prisma.placeAdminInvite.findUnique({
    where: { tokenHash: hashOf(input.token) },
    include: { place: { select: { name: true } } },
  });
  if (!invite) {
    throw errors.adminInviteInvalid();
  }
  const { placeId, tokenHash } = invite;
  const placeName = invite.place.name;

  // An existing admin trying the link must not use it up.
  if (await isTelegramUserPlaceAdmin(telegramUserId, placeId)) {
    return { placeName, alreadyAdmin: true };
  }

  const user = await findOrCreateTelegramUser(input);
  const accepted = await prisma.$transaction(async (tx) => {
    const claimed = await tx.placeAdminInvite.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (claimed.count === 0) {
      return false;
    }
    await tx.placeAdmin.upsert({
      where: { userId_placeId: { userId: user.id, placeId } },
      create: { userId: user.id, placeId },
      update: {},
    });
    return true;
  });
  if (accepted) {
    return { placeName, alreadyAdmin: false };
  }
  // A double tap: the other request may have just used it for this user.
  if (await isTelegramUserPlaceAdmin(telegramUserId, placeId)) {
    return { placeName, alreadyAdmin: true };
  }
  throw errors.adminInviteInvalid();
}
