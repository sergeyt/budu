import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { BotUserDto } from "@/lib/bot/types";
import { verifyUserLinkCode } from "@/lib/telegramLinkCode";
import { errors } from "@/lib/error";

export async function findOrCreateTelegramUser(input: {
  telegram_user_id: number;
  username?: string;
  first_name?: string;
}): Promise<BotUserDto> {
  const tid = BigInt(input.telegram_user_id);
  const username = input.username ?? null;
  const firstName = input.first_name ?? null;
  const idHint = `tg_${input.telegram_user_id}_${crypto
    .randomUUID()
    .replace(/-/g, "")
    .slice(0, 12)}`;

  const user = await prisma.user.upsert({
    where: { telegram_user_id: tid },
    create: {
      id: idHint,
      name: firstName,
      telegram_user_id: tid,
      telegram_username: username,
      telegram_first_name: firstName,
    },
    update: {
      telegram_username: username,
      telegram_first_name: firstName,
    },
    select: {
      id: true,
      name: true,
      telegram_user_id: true,
      telegram_username: true,
      telegram_first_name: true,
    },
  });

  return toDto(user);
}

type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
  telegram_user_id: bigint | null;
  telegram_username: string | null;
  telegram_first_name: string | null;
  _count: { accounts: number };
};

function isRealOAuthUser(user: UserRow): boolean {
  return !!user.email || user._count.accounts > 0;
}

function toDto(user: {
  id: string;
  name: string | null;
  telegram_user_id: bigint | null;
  telegram_username: string | null;
  telegram_first_name: string | null;
}): BotUserDto {
  return {
    id: user.id,
    name: user.name,
    telegram_user_id: user.telegram_user_id?.toString() ?? null,
    telegram_username: user.telegram_username,
    telegram_first_name: user.telegram_first_name,
  };
}

const userSelect = {
  id: true,
  name: true,
  email: true,
  telegram_user_id: true,
  telegram_username: true,
  telegram_first_name: true,
  _count: { select: { accounts: true } },
} as const;

/**
 * Attach a Telegram identity to a Budu user identified by a short-lived
 * HMAC link code (minted via `POST /api/me/telegram-link`).
 *
 * Merges bot-only orphan rows that already hold this telegram_user_id;
 * refuses to steal the id from another OAuth-backed user.
 */
export async function linkTelegramAccount(input: {
  code: string;
  telegram_user_id: number;
  username?: string;
  first_name?: string;
}): Promise<BotUserDto> {
  const verified = verifyUserLinkCode(input.code);
  if (!verified.ok) {
    throw errors.invalidUserLinkCode(verified.error);
  }

  const tid = BigInt(input.telegram_user_id);
  const username = input.username ?? null;
  const firstName = input.first_name ?? null;

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: verified.user_id },
      select: userSelect,
    });
    if (!target) {
      throw errors.userNotFound();
    }

    if (target.telegram_user_id != null) {
      if (target.telegram_user_id === tid) {
        const updated = await tx.user.update({
          where: { id: target.id },
          data: {
            telegram_username: username,
            telegram_first_name: firstName,
          },
          select: userSelect,
        });
        return toDto(updated);
      }
      throw errors.telegramAlreadyLinked();
    }

    const owner = await tx.user.findUnique({
      where: { telegram_user_id: tid },
      select: userSelect,
    });

    if (owner && owner.id !== target.id) {
      if (isRealOAuthUser(owner)) {
        throw errors.telegramOwnedByOtherUser();
      }
      await mergeOrphanTelegramUser(tx, owner.id, target.id);
    }

    const updated = await tx.user.update({
      where: { id: target.id },
      data: {
        telegram_user_id: tid,
        telegram_username: username,
        telegram_first_name: firstName,
      },
      select: userSelect,
    });
    return toDto(updated);
  });
}

async function mergeOrphanTelegramUser(
  tx: Prisma.TransactionClient,
  orphanId: string,
  targetId: string,
): Promise<void> {
  // Free the unique telegram_user_id before assigning it to the target.
  await tx.user.update({
    where: { id: orphanId },
    data: {
      telegram_user_id: null,
      telegram_username: null,
      telegram_first_name: null,
    },
  });

  const orphanRegs = await tx.registration.findMany({
    where: { user_id: orphanId },
    select: { id: true, event_id: true },
  });
  for (const reg of orphanRegs) {
    const clash = await tx.registration.findUnique({
      where: {
        user_id_event_id: { user_id: targetId, event_id: reg.event_id },
      },
      select: { id: true },
    });
    if (clash) {
      await tx.registration.delete({ where: { id: reg.id } });
    } else {
      await tx.registration.update({
        where: { id: reg.id },
        data: { user_id: targetId },
      });
    }
  }

  const orphanAdmins = await tx.placeAdmin.findMany({
    where: { user_id: orphanId },
    select: { id: true, place_id: true },
  });
  for (const admin of orphanAdmins) {
    const clash = await tx.placeAdmin.findUnique({
      where: {
        user_id_place_id: { user_id: targetId, place_id: admin.place_id },
      },
      select: { id: true },
    });
    if (clash) {
      await tx.placeAdmin.delete({ where: { id: admin.id } });
    } else {
      await tx.placeAdmin.update({
        where: { id: admin.id },
        data: { user_id: targetId },
      });
    }
  }

  await tx.booking.updateMany({
    where: { user_id: orphanId },
    data: { user_id: targetId },
  });
  await tx.booking.updateMany({
    where: { created_by_id: orphanId },
    data: { created_by_id: targetId },
  });

  await tx.user.delete({ where: { id: orphanId } });
}
