import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type {
  AnnounceableEventDto,
  AnnouncementRefDto,
  EventDto,
  ParticipantDto,
} from "@/lib/bot/types";
import { displayNameForUser, displayNameSelect } from "@/lib/bot/participants";

function toEventDto(row: {
  id: string;
  title: string;
  description: string | null;
  start_at: Date;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  status: EventDto["status"];
  place_id: string;
  place: { name: string; timezone: string };
}): EventDto {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    start_at: row.start_at.toISOString(),
    duration_minutes: row.duration_minutes,
    capacity: row.capacity,
    reserve_capacity: row.reserve_capacity,
    status: row.status,
    place_id: row.place_id,
    place_name: row.place.name,
    place_timezone: row.place.timezone,
  };
}

const eventInclude = {
  place: { select: { name: true, timezone: true } },
} as const;

export async function findEventById(eventId: string): Promise<EventDto | null> {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: eventInclude,
  });
  return event ? toEventDto(event) : null;
}

export async function findNextEventForPlace(
  placeId: string,
): Promise<EventDto | null> {
  const event = await prisma.event.findFirst({
    where: {
      place_id: placeId,
      status: "SCHEDULED",
      start_at: { gt: new Date() },
    },
    orderBy: { start_at: "asc" },
    include: eventInclude,
  });
  return event ? toEventDto(event) : null;
}

export async function listUpcomingEvents(
  placeId: string,
  limit: number,
): Promise<EventDto[]> {
  const events = await prisma.event.findMany({
    where: {
      place_id: placeId,
      status: "SCHEDULED",
      start_at: { gt: new Date() },
    },
    orderBy: { start_at: "asc" },
    take: limit,
    include: eventInclude,
  });
  return events.map(toEventDto);
}

type DueRow = {
  id: string;
  title: string;
  description: string | null;
  start_at: Date;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  status: EventDto["status"];
  place_id: string;
  place_name: string;
  place_timezone: string;
  announce_offset_minutes: number;
  announcements: AnnouncementRefDto[] | null;
};

export async function listEventsDueForAnnouncement(
  now: Date = new Date(),
): Promise<AnnounceableEventDto[]> {
  const nowIso = now.toISOString();
  const rows = await prisma.$queryRaw<DueRow[]>(Prisma.sql`
    SELECT
      e.id, e.title, e.description, e.start_at,
      e.duration_minutes,
      e.capacity, e.reserve_capacity, e.status,
      e.place_id,
      p.name AS place_name, p.timezone AS place_timezone,
      COALESCE(t.announce_offset_minutes, 1440) AS announce_offset_minutes,
      e.announcements
    FROM events e
    JOIN places p ON p.id = e.place_id
    LEFT JOIN event_templates t ON t.id = e.template_id
    WHERE e.status = 'SCHEDULED'
      AND e.start_at > ${nowIso}::timestamp
      AND e.start_at - (COALESCE(t.announce_offset_minutes, 1440) * INTERVAL '1 minute')
          <= ${nowIso}::timestamp
    ORDER BY e.start_at ASC
  `);

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    start_at: row.start_at.toISOString(),
    duration_minutes: row.duration_minutes,
    capacity: row.capacity,
    reserve_capacity: row.reserve_capacity,
    status: row.status,
    place_id: row.place_id,
    place_name: row.place_name,
    place_timezone: row.place_timezone,
    announce_offset_minutes: row.announce_offset_minutes,
    announcements: row.announcements,
  }));
}

export async function listParticipants(
  eventId: string,
): Promise<ParticipantDto[]> {
  const rows = await prisma.registration.findMany({
    where: { event_id: eventId },
    include: { user: { select: displayNameSelect } },
    orderBy: [{ status: "asc" }, { created_at: "asc" }],
  });
  return rows.map((r) => ({
    user_id: r.user_id,
    status: r.status,
    created_at: r.created_at.toISOString(),
    display_name: displayNameForUser(r.user),
  }));
}
