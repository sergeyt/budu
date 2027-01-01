import { prisma } from "@/lib/prisma";
import { errors } from "@/lib/error";
import { RegistrationStatus } from "@/types/model";

export { publicCalendarUrl } from "@/lib/calendarUrl";

export async function getPlaceForCalendar(placeId: string) {
  const place = await prisma.place.findUnique({
    where: { id: placeId, archived_at: null },
  });
  if (!place) {
    throw errors.placeNotFound();
  }
  return place;
}

export type CalendarEventDto = {
  id: string;
  title: string;
  description: string | null;
  start_at: string;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  status: string;
};

export async function listPlaceEventsInRange(opts: {
  placeId: string;
  from: Date;
  to: Date;
  includeCancelled?: boolean;
}): Promise<CalendarEventDto[]> {
  const events = await prisma.event.findMany({
    where: {
      place_id: opts.placeId,
      start_at: { gte: opts.from, lt: opts.to },
      ...(opts.includeCancelled ? {} : { status: "SCHEDULED" }),
    },
    orderBy: { start_at: "asc" },
  });
  return events.map((e) => ({
    id: e.id,
    title: e.title,
    description: e.description,
    start_at: e.start_at.toISOString(),
    duration_minutes: e.duration_minutes,
    capacity: e.capacity,
    reserve_capacity: e.reserve_capacity,
    status: e.status,
  }));
}

export type CalendarParticipantDto = {
  user_id: string;
  status: "CONFIRMED" | "RESERVED";
  display_name: string;
  created_at: string;
};

export async function getEventDetailForPlace(opts: {
  placeId: string;
  eventId: string;
  includeCancelled?: boolean;
}) {
  const event = await prisma.event.findFirst({
    where: {
      id: opts.eventId,
      place_id: opts.placeId,
      ...(opts.includeCancelled ? {} : { status: "SCHEDULED" }),
    },
    include: {
      place: { select: { timezone: true, name: true } },
      banner: { select: { id: true, kind: true, value: true } },
      regs: {
        include: { user: { select: { name: true, image: true } } },
        orderBy: [{ status: "asc" }, { created_at: "asc" }],
      },
    },
  });
  if (!event) {
    throw errors.eventNotFound();
  }

  const participants: CalendarParticipantDto[] = event.regs.map((r) => ({
    user_id: r.user_id,
    status: r.status as "CONFIRMED" | "RESERVED",
    display_name: (r.user.name || "Anonymous").trim(),
    created_at: r.created_at.toISOString(),
  }));

  const confirmed = participants.filter(
    (p) => p.status === RegistrationStatus.CONFIRMED,
  );
  const reserved = participants.filter(
    (p) => p.status === RegistrationStatus.RESERVED,
  );

  return {
    id: event.id,
    title: event.title,
    description: event.description,
    start_at: event.start_at.toISOString(),
    duration_minutes: event.duration_minutes,
    capacity: event.capacity,
    reserve_capacity: event.reserve_capacity,
    status: event.status,
    cancel_reason: event.cancel_reason,
    place_name: event.place.name,
    place_timezone: event.place.timezone,
    place_id: event.place_id,
    banner: event.banner
      ? {
          id: event.banner.id,
          kind: event.banner.kind,
          url: event.banner.kind === "URL" ? event.banner.value : null,
        }
      : null,
    participants: [...confirmed, ...reserved],
  };
}
