import { Prisma } from "@prisma/client";
import { holdPlace } from "@/lib/places";
import { prisma } from "@/lib/prisma";
import { nextOccurrencesUtc } from "@/lib/templates";
import type { MaterializeResultDto } from "@/lib/bot/types";

const MIN_HORIZON_DAYS = 8;

export async function materializeUpcoming(
  now: Date = new Date(),
): Promise<MaterializeResultDto> {
  const templates = await prisma.eventTemplate.findMany({
    where: { enabled: true },
    include: { place: { select: { timezone: true } } },
    orderBy: [{ place: { name: "asc" } }, { title: "asc" }],
  });

  const result: MaterializeResultDto = {
    scanned: templates.length,
    inserted: 0,
    errors: [],
  };

  for (const tpl of templates) {
    try {
      const occs = nextOccurrencesUtc({
        daysOfWeek: tpl.days_of_week,
        localTime: tpl.local_time,
        timezone: tpl.place.timezone,
        fromUtc: now,
        // An event must exist before its announcement is due.
        daysAhead: Math.max(
          MIN_HORIZON_DAYS,
          Math.ceil(tpl.announce_offset_minutes / (24 * 60)) + 1,
        ),
      });
      for (const startAt of occs) {
        const inserted = await insertOccurrence(tpl, startAt);
        if (inserted) {
          result.inserted++;
        }
      }
    } catch (err) {
      result.errors.push({
        template_id: tpl.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return result;
}

async function insertOccurrence(
  tpl: {
    id: string;
    title: string;
    description: string | null;
    info_url: string | null;
    duration_minutes: number | null;
    capacity: number | null;
    reserve_capacity: number | null;
    place_id: string;
  },
  startAt: Date,
): Promise<boolean> {
  const id = `ev_${crypto.randomUUID().replace(/-/g, "")}`;
  try {
    return await prisma.$transaction(async (tx) => {
      if (!(await holdPlace(tx, tpl.place_id))) {
        return false;
      }
      // The template was read earlier; its banner may have changed since.
      const [current] = await tx.$queryRaw<{ banner_id: string | null }[]>`
        SELECT banner_id FROM event_templates WHERE id = ${tpl.id} FOR SHARE
      `;
      if (!current) {
        return false;
      }
      await tx.event.create({
        data: {
          id,
          title: tpl.title,
          description: tpl.description,
          info_url: tpl.info_url,
          banner_id: current.banner_id,
          start_at: startAt,
          duration_minutes: tpl.duration_minutes,
          place_id: tpl.place_id,
          template_id: tpl.id,
          template_slot: startAt,
          capacity: tpl.capacity,
          reserve_capacity: tpl.reserve_capacity,
        },
      });
      return true;
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return false;
    }
    throw err;
  }
}
