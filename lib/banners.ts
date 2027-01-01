import { Prisma } from "@prisma/client";
import { errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";

export type BannerKindName = "URL" | "TELEGRAM";

/** What a browser may see. Telegram file ids stay on the server. */
export type PublicBanner = {
  id: string;
  kind: BannerKindName;
  url: string | null;
  created_at?: string;
};

export type StoredBanner = {
  id: string;
  place_id: string;
  kind: BannerKindName;
  value: string;
  file_unique_id: string | null;
};

type Db = Prisma.TransactionClient | typeof prisma;

const HTTPS = /^https:\/\//i;

export function isHttpsUrl(value: string): boolean {
  if (!HTTPS.test(value) || value.length > 2000) {
    return false;
  }
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function toPublicBanner(row: {
  id: string;
  kind: BannerKindName;
  value: string;
  created_at?: Date;
}): PublicBanner {
  return {
    id: row.id,
    kind: row.kind,
    url: row.kind === "URL" ? row.value : null,
    ...(row.created_at && { created_at: row.created_at.toISOString() }),
  };
}

/** Drop a Telegram file id before a response leaves the server. */
export function publicBanner<
  T extends { kind: BannerKindName; value?: string; url?: string | null },
>(banner: T | null): (Omit<T, "value"> & { url: string | null }) | null {
  if (!banner) {
    return null;
  }
  const { value, ...rest } = banner;
  return {
    ...rest,
    url: banner.kind === "URL" ? (banner.url ?? value ?? null) : null,
  };
}

export async function listPlaceBanners(
  placeId: string,
): Promise<PublicBanner[]> {
  const rows = await prisma.placeBanner.findMany({
    where: { place_id: placeId },
    orderBy: { created_at: "desc" },
    take: 24,
  });
  return rows.map(toPublicBanner);
}

export async function upsertUrlBanner(
  db: Db,
  placeId: string,
  url: string,
): Promise<StoredBanner> {
  const row = await db.placeBanner.upsert({
    where: {
      place_id_kind_value: { place_id: placeId, kind: "URL", value: url },
    },
    create: { place_id: placeId, kind: "URL", value: url },
    update: {},
  });
  return row;
}

export async function upsertTelegramBanner(
  db: Db,
  placeId: string,
  fileId: string,
  fileUniqueId: string,
): Promise<StoredBanner> {
  const existing = await db.placeBanner.findFirst({
    where: {
      place_id: placeId,
      kind: "TELEGRAM",
      file_unique_id: fileUniqueId,
    },
  });
  if (existing) {
    if (existing.value === fileId) {
      return existing;
    }
    try {
      return await db.placeBanner.update({
        where: { id: existing.id },
        data: { value: fileId },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        const other = await db.placeBanner.findUnique({
          where: {
            place_id_kind_value: {
              place_id: placeId,
              kind: "TELEGRAM",
              value: fileId,
            },
          },
        });
        if (other) {
          return other;
        }
      }
      throw err;
    }
  }
  return await db.placeBanner.upsert({
    where: {
      place_id_kind_value: {
        place_id: placeId,
        kind: "TELEGRAM",
        value: fileId,
      },
    },
    create: {
      place_id: placeId,
      kind: "TELEGRAM",
      value: fileId,
      file_unique_id: fileUniqueId,
    },
    update: { file_unique_id: fileUniqueId },
  });
}

/** The banner must belong to this place. A foreign id is refused. */
export async function bannerForPlace(
  placeId: string,
  bannerId: string,
): Promise<StoredBanner> {
  const row = await prisma.placeBanner.findUnique({ where: { id: bannerId } });
  if (!row) {
    throw errors.bannerNotFound();
  }
  if (row.place_id !== placeId) {
    throw errors.forbidden();
  }
  return row;
}

/**
 * `undefined` when the caller did not mention a banner.
 * `null` clears it. A url is stored and its id is returned.
 */
export async function resolveBannerId(
  placeId: string,
  input: { banner_id?: string | null; banner_url?: string | null },
): Promise<string | null | undefined> {
  if (input.banner_url) {
    const row = await upsertUrlBanner(prisma, placeId, input.banner_url);
    return row.id;
  }
  if (input.banner_id === undefined) {
    return undefined;
  }
  if (input.banner_id === null) {
    return null;
  }
  const row = await bannerForPlace(placeId, input.banner_id);
  return row.id;
}

export type BannerAssignment =
  | null
  | { id: string }
  | { url: string }
  | { file_id: string; file_unique_id: string };

/** Resolve a bot admin's banner choice to an id, or null to clear it. */
export async function resolveBannerAssignment(
  placeId: string,
  assignment: BannerAssignment,
): Promise<string | null> {
  if (assignment === null) {
    return null;
  }
  if ("id" in assignment) {
    const row = await bannerForPlace(placeId, assignment.id);
    return row.id;
  }
  if ("url" in assignment) {
    const row = await upsertUrlBanner(prisma, placeId, assignment.url);
    return row.id;
  }
  const row = await upsertTelegramBanner(
    prisma,
    placeId,
    assignment.file_id,
    assignment.file_unique_id,
  );
  return row.id;
}
