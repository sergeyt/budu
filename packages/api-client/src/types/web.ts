/** JSON shapes returned by public `/api/*` routes (browser client). */

export type WebPlace = {
  id: string;
  name: string;
  description?: string | null;
  location?: string | null;
  info_url?: string | null;
  timezone: string;
  created_at: string;
  updated_at: string;
};

export type WebEvent = {
  id: string;
  title: string;
  description?: string | null;
  start_at: string;
  duration_minutes?: number | null;
  capacity?: number | null;
  reserve_capacity?: number | null;
  status?: "SCHEDULED" | "CANCELLED";
  cancel_reason?: string | null;
  regs?: WebRegistration[];
};

export type WebEventDetail = {
  id: string;
  title: string;
  description: string | null;
  start_at: string;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  status: string;
  cancel_reason: string | null;
  place_name: string;
  place_timezone: string;
  participants: Array<{
    user_id: string;
    status: "CONFIRMED" | "RESERVED";
    display_name: string;
    created_at: string;
  }>;
};

export type UpdateEventBody = {
  title?: string;
  description?: string | null;
  info_url?: string | null;
  start_at?: string;
  duration_minutes?: number | null;
  capacity?: number | null;
  reserve_capacity?: number | null;
};

export type CancelEventBody = {
  reason: string;
};

export type WebRegistration = {
  id: string;
  user_id: string;
  status: "CONFIRMED" | "RESERVED";
  created_at: string;
  user?: { name?: string | null; email?: string | null; image?: string | null };
};

export type WebEventTemplate = {
  id: string;
  place_id: string;
  title: string;
  description?: string | null;
  info_url?: string | null;
  days_of_week: number[];
  local_time: string;
  duration_minutes?: number | null;
  capacity?: number | null;
  reserve_capacity?: number | null;
  announce_offset_minutes: number;
  enabled: boolean;
  created_at: string;
  updated_at: string;
};

export type TemplateChannel = {
  id: string;
  template_id: string;
  type: string;
  target: string;
  label: string | null;
};

export type RegisterResponse = {
  ok: true;
  status: "CONFIRMED" | "RESERVED";
  regs: WebRegistration[];
};

export type UnregisterResponse = {
  ok: true;
  unregistered: boolean;
  promoted: boolean;
  regs: WebRegistration[];
};

export type SuperAdminAction =
  { type: "reuse_event" } | { type: "telegram_link" };

export type TelegramLinkResponse = {
  code: string;
  instructions: string;
};

export type UpdatePreferencesBody = { locale: "ru" | "en" };

export type BookingHours = {
  days_of_week: number[];
  /** "HH:MM" at the place; closing at or before opening = the next day. */
  opens_at: string;
  closes_at: string;
  slot_minutes: number;
};

export type WebResource = {
  id: string;
  name: string;
  sort_order: number;
  active: boolean;
};

export type BookingSettings = {
  timezone: string;
  booking_enabled: boolean;
  booking_days_ahead: number;
  max_bookings_per_user: number;
  booking_cancel_cutoff_minutes: number;
  booking_hours: BookingHours[];
  resources: WebResource[];
};

export type UpdateBookingSettingsBody = Partial<
  Omit<BookingSettings, "timezone" | "resources">
>;

export type UpdateResourceBody = Partial<Omit<WebResource, "id">>;

/** A booking or block as staff see it. */
export type StaffBooking = {
  id: string;
  resource_id: string;
  resource_name: string;
  start_at: string;
  end_at: string;
  type: "PLAYER" | "STAFF" | "BLOCK";
  player_name: string | null;
  note: string | null;
};

export type PlaceBookings = {
  bookings: StaffBooking[];
  events: { title: string; start_at: string; end_at: string }[];
};

export type ReserveBody = {
  type: "STAFF" | "BLOCK";
  resource_ids?: string[];
  start_at: string;
  end_at: string;
  note: string;
};

export type CancelBookingsBody = { booking_ids: string[]; reason?: string };

/** Request bodies — mirror `lib/validation` without a zod dependency here. */
export type CreatePlaceBody = {
  name: string;
  location?: string | null;
  description?: string | null;
  info_url?: string | null;
  timezone: string;
};

export type UpdatePlaceBody = Partial<CreatePlaceBody>;

export type CreateEventBody = {
  place_id: string;
  title: string;
  description: string | null;
  start_at: string;
  capacity?: number | null;
  reserve_capacity?: number | null;
  chat_id?: string | null;
};

export type CreateEventTemplateBody = {
  title: string;
  description?: string | null;
  info_url?: string | null;
  days_of_week: number[];
  local_time: string;
  duration_minutes?: number | null;
  capacity?: number | null;
  reserve_capacity?: number | null;
  announce_offset_minutes?: number;
  enabled?: boolean;
};

export type UpdateEventTemplateBody = Partial<CreateEventTemplateBody>;

export type ImportTemplatesMarkdownBody = {
  markdown: string;
  /** When true (default), templates absent from the document are deleted. */
  prune?: boolean;
};

export type ImportTemplatesMarkdownResult = {
  created: number;
  updated: number;
  deleted: number;
  templates: WebEventTemplate[];
};

export type AddPlaceAdminBody = {
  user_email: string;
};

export type UpsertTemplateChannelBody = {
  type: string;
  target: string;
  label?: string | null;
};
