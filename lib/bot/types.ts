/** JSON shapes returned by `/api/internal/bot/*`. Dates are ISO strings. */

export type BotUserDto = {
  id: string;
  name: string | null;
  telegram_user_id: string | null;
  telegram_username: string | null;
  telegram_first_name: string | null;
};

export type PlaceDto = {
  id: string;
  name: string;
  description: string | null;
  location: string | null;
  info_url: string | null;
};

export type BannerDto = {
  id: string;
  kind: "URL" | "TELEGRAM";
  /** https URL for a URL banner. Null for a Telegram photo on a public response. */
  url: string | null;
  /**
   * https URL or Telegram file_id. Set on the internal bot API so the bot can
   * send the photo. Omitted from browser responses.
   */
  value?: string;
};

export type EventDto = {
  id: string;
  title: string;
  description: string | null;
  start_at: string;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  status: "SCHEDULED" | "CANCELLED";
  place_id: string;
  place_name: string;
  place_timezone: string;
  banner: BannerDto | null;
};

export type AnnounceableEventDto = EventDto & {
  announce_offset_minutes: number;
  announcements: AnnouncementRefDto[] | null;
};

export type ParticipantDto = {
  user_id: string;
  status: "CONFIRMED" | "RESERVED";
  created_at: string;
  display_name: string;
};

export type AnnouncementRefDto = {
  chat_id: string;
  message_id: number;
  last_rendered_at: string;
  last_signature: string;
  reply_markup?: Record<string, unknown>;
  /** Absent on messages posted before banners; those are text. */
  media?: "text" | "photo";
  banner_key?: string | null;
};

export type TelegramChannelDto = {
  target: string;
  label: string | null;
};

export type TemplateDto = {
  id: string;
  place_id: string;
  place_name: string;
  place_timezone: string;
  title: string;
  description: string | null;
  info_url: string | null;
  banner: BannerDto | null;
  days_of_week: number[];
  local_time: string;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  announce_offset_minutes: number;
  enabled: boolean;
};

export type AdminPlaceDto = {
  place: PlaceDto;
  is_super_admin: boolean;
  events: EventDto[];
  templates: TemplateDto[];
};

export type RegisterOutcomeDto =
  | { ok: true; status: "CONFIRMED" | "RESERVED"; already_registered: false }
  | { ok: true; status: "CONFIRMED" | "RESERVED"; already_registered: true }
  | {
      ok: false;
      reason: "FULL" | "EVENT_NOT_FOUND" | "EVENT_CANCELLED" | "WINDOW_CLOSED";
    };

export type CancelOutcomeDto = {
  unregistered: boolean;
  promoted_user_id: string | null;
};

export type MaterializeResultDto = {
  scanned: number;
  inserted: number;
  errors: Array<{ template_id: string; error: string }>;
};
