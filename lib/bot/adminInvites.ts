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
      token_hash: hashOf(token),
      place_id: placeId,
      expires_at: new Date(Date.now() + TTL_MS),
    },
  });
  return { token };
}

export async function acceptAdminInvite(input: {
  token: string;
  telegram_user_id: number;
  username?: string;
  first_name?: string;
}): Promise<{ place_name: string; already_admin: boolean }> {
  const { telegram_user_id: telegramUserId } = input;
  const invite = await prisma.placeAdminInvite.findUnique({
    where: { token_hash: hashOf(input.token) },
    include: { place: { select: { name: true } } },
  });
  if (!invite) {
    throw errors.adminInviteInvalid();
  }
  const { place_id: placeId, token_hash: tokenHash } = invite;
  const placeName = invite.place.name;

  // An existing admin trying the link must not use it up.
  if (await isTelegramUserPlaceAdmin(telegramUserId, placeId)) {
    return { place_name: placeName, already_admin: true };
  }

  const user = await findOrCreateTelegramUser(input);
  const accepted = await prisma.$transaction(async (tx) => {
    const claimed = await tx.placeAdminInvite.updateMany({
      where: {
        token_hash: tokenHash,
        used_at: null,
        expires_at: { gt: new Date() },
      },
      data: { used_at: new Date() },
    });
    if (claimed.count === 0) {
      return false;
    }
    await tx.placeAdmin.upsert({
      where: { user_id_place_id: { user_id: user.id, place_id: placeId } },
      create: { user_id: user.id, place_id: placeId },
      update: {},
    });
    return true;
  });
  if (accepted) {
    return { place_name: placeName, already_admin: false };
  }
  // A double tap: the other request may have just used it for this user.
  if (await isTelegramUserPlaceAdmin(telegramUserId, placeId)) {
    return { place_name: placeName, already_admin: true };
  }
  throw errors.adminInviteInvalid();
}
