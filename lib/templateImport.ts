import type { Prisma } from "@prisma/client";
import { upsertUrlBanner } from "@/lib/banners";
import { carryBannerToEvents, refreshLater } from "@/lib/eventAdmin";
import { lockActivePlace } from "@/lib/places";
import { prisma } from "@/lib/prisma";
import { localTimeToDate } from "@/lib/templates";
import {
  parseTemplatesMarkdown,
  type TemplateMarkdownFields,
  type TemplateMarkdownParseError,
} from "@/lib/templateMarkdown";

export type ImportTemplatesResult = {
  created: number;
  updated: number;
  deleted: number;
  templates: Awaited<ReturnType<typeof prisma.eventTemplate.findMany>>;
};

export type ImportTemplatesFailure = {
  errors: TemplateMarkdownParseError[];
};

/**
 * Apply a Markdown schedule document to a place.
 *
 * - Entries with an `id` that belongs to this place are updated.
 * - Other entries are created (unknown/foreign ids are ignored).
 * - When `prune` is true, templates missing from the document are deleted.
 */
export async function importTemplatesMarkdown(
  placeId: string,
  markdown: string,
  opts: { prune: boolean },
): Promise<
  | { ok: true; result: ImportTemplatesResult }
  | { ok: false; failure: ImportTemplatesFailure }
> {
  const parsed = parseTemplatesMarkdown(markdown);
  if (!parsed.ok) {
    return { ok: false, failure: { errors: parsed.errors } };
  }

  const existing = await prisma.eventTemplate.findMany({
    where: { place_id: placeId },
    select: { id: true },
  });
  const existingIds = new Set(existing.map((t) => t.id));

  const eventIds: string[] = [];
  const result = await prisma.$transaction(async (tx) => {
    await lockActivePlace(tx, placeId);
    let created = 0;
    let updated = 0;
    const keptIds = new Set<string>();

    for (const entry of parsed.templates) {
      const data = toPrismaData(entry);
      const bannerId = await bannerIdForImport(tx, placeId, entry.banner_url);
      if (entry.id && existingIds.has(entry.id)) {
        if (bannerId !== undefined) {
          eventIds.push(...(await carryBannerToEvents(tx, entry.id, bannerId)));
        }
        await tx.eventTemplate.update({
          where: { id: entry.id },
          data: {
            ...data,
            ...(bannerId !== undefined && { banner_id: bannerId }),
          },
        });
        keptIds.add(entry.id);
        updated += 1;
      } else {
        const row = await tx.eventTemplate.create({
          data: {
            place_id: placeId,
            ...data,
            ...(bannerId ? { banner_id: bannerId } : {}),
          },
        });
        keptIds.add(row.id);
        created += 1;
      }
    }

    let deleted = 0;
    if (opts.prune) {
      const toDelete = existing
        .map((t) => t.id)
        .filter((id) => !keptIds.has(id));
      if (toDelete.length > 0) {
        const del = await tx.eventTemplate.deleteMany({
          where: { place_id: placeId, id: { in: toDelete } },
        });
        deleted = del.count;
      }
    }

    const templates = await tx.eventTemplate.findMany({
      where: { place_id: placeId },
      orderBy: [
        { enabled: "desc" },
        { days_of_week: "asc" },
        { local_time: "asc" },
      ],
    });

    return { created, updated, deleted, templates };
  });

  refreshLater(eventIds);
  return { ok: true, result };
}

async function bannerIdForImport(
  tx: Prisma.TransactionClient,
  placeId: string,
  bannerUrl: string | null | undefined,
): Promise<string | null | undefined> {
  if (bannerUrl === undefined) {
    return undefined;
  }
  if (bannerUrl === null) {
    return null;
  }
  const row = await upsertUrlBanner(tx, placeId, bannerUrl);
  return row.id;
}

function toPrismaData(entry: TemplateMarkdownFields) {
  return {
    title: entry.title,
    description: entry.description,
    info_url: entry.info_url,
    days_of_week: entry.days_of_week,
    local_time: localTimeToDate(entry.local_time),
    duration_minutes: entry.duration_minutes,
    capacity: entry.capacity,
    reserve_capacity: entry.reserve_capacity,
    announce_offset_minutes: entry.announce_offset_minutes,
    enabled: entry.enabled,
  };
}
