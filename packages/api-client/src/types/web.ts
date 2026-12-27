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
