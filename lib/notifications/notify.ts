import { prisma } from "@/lib/prisma";
import { ChannelType } from "@/types/model";
import { getEffectiveChannelsForEvent } from "./effectiveChannels";
// TODO unify interface of sending message to given chat
import { sendMessage as sendMaxMessage } from "./transports/max";
import { formatEventWhen } from "@budu/api-client/announcement";
import { getTranslations } from "@/lib/locale";
import { log } from "@/lib/log";

type ChangeType = "REGISTERED" | "WAITLISTED" | "UNREGISTERED" | "PROMOTED";

const PARTICIPANT_LIST_LIMIT = 15;
type User = { name?: string | null; email?: string | null };

function displayName(u?: User) {
  return (u?.name || u?.email || "Anonymous").trim();
}

/**
 * Post a sign-up change to channels that cannot edit a live announcement.
 * Telegram is handled by `refreshAnnouncements`.
 */
export async function notifyEventChange(opts: {
  req: Request;
  eventId: string;
  type: ChangeType;
  actor?: string | null;
}) {
  const event = await prisma.event.findUnique({
    where: { id: opts.eventId },
    include: { place: true },
  });
  if (!event) {
    log.warn("notifyEventChange: event not found", { event_id: opts.eventId });
    return;
  }

  const channels = (await getEffectiveChannelsForEvent(event.id)).filter(
    (c) => c.type === ChannelType.MAX,
  );
  if (!channels.length) {
    log.info("notifyEventChange: no connected channels", {
      event_id: event.id,
    });
    return;
  }

  const t = await getTranslations(opts.req, "notifications");

  // Current counts
  const [confirmedCount, reservedCount] = await Promise.all([
    prisma.registration.count({
      where: { event_id: event.id, status: "CONFIRMED" },
    }),
    prisma.registration.count({
      where: { event_id: event.id, status: "RESERVED" },
    }),
  ]);

  // Pull participants (ordered: CONFIRMED first by created_at, then RESERVED)
  const regs = await prisma.registration.findMany({
    where: { event_id: event.id },
    include: { user: { select: { name: true } } },
    orderBy: [{ status: "asc" }, { created_at: "asc" }], // "CONFIRMED" < "RESERVED"
  });

  // Prepare a compact list up to PARTICIPANT_LIST_LIMIT
  const confirmed = regs.filter((r) => r.status === "CONFIRMED");
  const reserved = regs.filter((r) => r.status === "RESERVED");

  const merged = [...confirmed, ...reserved];
  const truncated = merged.slice(0, PARTICIPANT_LIST_LIMIT);
  const remaining = merged.length - truncated.length;

  const participants = truncated.map((r) => {
    const icon = r.status === "CONFIRMED" ? "✅" : "⏳";
    return `${icon} ${displayName(r.user)}`;
  });

  // Header lines
  const when = formatEventWhen(event.start_at, event.place.timezone);
  const place = event.place.name;
  const actor = opts.actor ?? "Someone";

  const lines: string[] = [];
  lines.push(t("event", { place, event: event.title, when }));

  const translationMap = {
    REGISTERED: "registered",
    WAITLISTED: "waitlisted",
    UNREGISTERED: "unregistered",
    PROMOTED: "promoted",
  };
  lines.push(t(translationMap[opts.type], { actor }));

  lines.push(
    t("counts", { confirmed: confirmedCount, reserved: reservedCount }),
  );

  // Participants section
  lines.push("");
  if (remaining > 0) {
    const limit = PARTICIPANT_LIST_LIMIT;
    lines.push(t("participants_header_limit", { limit }));
  } else {
    lines.push(t("participants_header"));
  }

  lines.push(...participants);

  if (remaining > 0) {
    lines.push(t("more_participants", { count: remaining }));
  }

  const text = lines.join("\n");

  for (const channel of channels) {
    await sendMaxMessage(channel.target, text);
  }
}
