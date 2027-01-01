import type { PlaceBookings } from "./web";

/** Wire DTOs from `/api/internal/bot/*` (dates as ISO strings over HTTP). */

export type BotUser = {
  id: string;
  name: string | null;
  telegram_user_id: string | null;
  telegram_username: string | null;
  telegram_first_name: string | null;
};

export type BotPlace = {
  id: string;
  name: string;
  description: string | null;
  location: string | null;
  info_url: string | null;
};

export type EventBanner = {
  id: string;
  kind: "URL" | "TELEGRAM";
  url: string | null;
  /** https URL or Telegram file_id. Present when the bot should send the photo. */
  value?: string;
};

export type EventRow = {
  id: string;
  title: string;
  description: string | null;
  start_at: Date;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  status: "SCHEDULED" | "CANCELLED";
  place_id: string;
  place_name: string;
  place_timezone: string;
  banner?: EventBanner | null;
};

export type AnnounceableEvent = EventRow & {
  announce_offset_minutes: number;
  announcements: Array<{ chat_id: string }> | null;
};

export type ParticipantRow = {
  user_id: string;
  status: "CONFIRMED" | "RESERVED";
  created_at: Date;
  display_name: string;
};

export type AnnouncementRef = {
  chat_id: string;
  message_id: number;
  last_rendered_at: string;
  last_signature: string;
  /** Buttons as posted, so the web app can edit the text and keep them. */
  reply_markup?: Record<string, unknown>;
  /** Absent on messages posted before banners; those are text. */
  media?: "text" | "photo";
  banner_key?: string | null;
};

export type TelegramChannel = {
  target: string;
  label: string | null;
};

export type TemplateRow = {
  id: string;
  place_id: string;
  place_name: string;
  place_timezone: string;
  title: string;
  description: string | null;
  info_url: string | null;
  banner?: EventBanner | null;
  days_of_week: number[];
  local_time: string;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  announce_offset_minutes: number;
  enabled: boolean;
};

export type AdminPlace = {
  place: BotPlace;
  is_super_admin: boolean;
  events: EventRow[];
  templates: TemplateRow[];
};

/** Today's bookings as the place's admins see them. */
export type AdminBookings = PlaceBookings & {
  /** "YYYY-MM-DD" at the place. */
  date: string;
  timezone: string;
  booking_enabled: boolean;
  has_tables: boolean;
  has_hours: boolean;
};

export type RegisterOutcome =
  | { ok: true; status: "CONFIRMED" | "RESERVED"; already_registered: false }
  | { ok: true; status: "CONFIRMED" | "RESERVED"; already_registered: true }
  | {
      ok: false;
      reason: "FULL" | "EVENT_NOT_FOUND" | "EVENT_CANCELLED" | "WINDOW_CLOSED";
    };

export type CancelOutcome = {
  unregistered: boolean;
  promoted_user_id: string | null;
};

export type MaterializeResult = {
  scanned: number;
  inserted: number;
  errors: Array<{ template_id: string; error: string }>;
};

export type CreateTemplateBody = {
  title: string;
  description?: string | null;
  days_of_week: number[];
  local_time: string;
  duration_minutes?: number | null;
  capacity?: number | null;
  reserve_capacity?: number | null;
  announce_offset_minutes?: number;
};

type EventDto = Omit<EventRow, "start_at"> & { start_at: string };

export function parseEvent(d: EventDto): EventRow {
  return { ...d, start_at: new Date(d.start_at), banner: d.banner ?? null };
}

export function parseAnnounceable(
  d: EventDto & {
    announce_offset_minutes: number;
    announcements: Array<{ chat_id: string }> | null;
  },
): AnnounceableEvent {
  return {
    ...parseEvent(d),
    announce_offset_minutes: d.announce_offset_minutes,
    announcements: d.announcements,
  };
}

export function parseParticipant(
  d: Omit<ParticipantRow, "created_at"> & { created_at: string },
): ParticipantRow {
  return { ...d, created_at: new Date(d.created_at) };
}
