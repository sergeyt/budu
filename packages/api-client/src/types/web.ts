/** JSON shapes returned by public `/api/*` routes (browser client). */

export type WebPlace = {
  id: string;
  name: string;
  description?: string | null;
  location?: string | null;
  infoUrl?: string | null;
  timezone: string;
  createdAt: string;
  updatedAt: string;
};

export type WebEvent = {
  id: string;
  title: string;
  description?: string | null;
  startAt: string;
  durationMinutes?: number | null;
  capacity?: number | null;
  reserveCapacity?: number | null;
  status?: "SCHEDULED" | "CANCELLED";
  cancelReason?: string | null;
  regs?: WebRegistration[];
};

export type WebEventDetail = {
  id: string;
  title: string;
  description: string | null;
  startAt: string;
  durationMinutes: number | null;
  capacity: number | null;
  reserveCapacity: number | null;
  status: string;
  cancelReason: string | null;
  placeName: string;
  placeTimezone: string;
  participants: Array<{
    userId: string;
    status: "CONFIRMED" | "RESERVED";
    displayName: string;
    createdAt: string;
  }>;
};

export type UpdateEventBody = {
  title?: string;
  description?: string | null;
  infoUrl?: string | null;
  startAt?: string;
  durationMinutes?: number | null;
  capacity?: number | null;
  reserveCapacity?: number | null;
};

export type CancelEventBody = {
  reason: string;
};

export type WebRegistration = {
  id: string;
  userId: string;
  status: "CONFIRMED" | "RESERVED";
  createdAt: string;
  user?: { name?: string | null; email?: string | null; image?: string | null };
};

export type WebEventTemplate = {
  id: string;
  placeId: string;
  title: string;
  description?: string | null;
  infoUrl?: string | null;
  daysOfWeek: number[];
  localTime: string;
  durationMinutes?: number | null;
  capacity?: number | null;
  reserveCapacity?: number | null;
  announceOffsetMinutes: number;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TemplateChannel = {
  id: string;
  templateId: string;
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
  infoUrl?: string | null;
  timezone: string;
};

export type UpdatePlaceBody = Partial<CreatePlaceBody>;

export type CreateEventBody = {
  placeId: string;
  title: string;
  description: string | null;
  startAt: string;
  capacity?: number | null;
  reserveCapacity?: number | null;
  chatId?: string | null;
};

export type CreateEventTemplateBody = {
  title: string;
  description?: string | null;
  infoUrl?: string | null;
  daysOfWeek: number[];
  localTime: string;
  durationMinutes?: number | null;
  capacity?: number | null;
  reserveCapacity?: number | null;
  announceOffsetMinutes?: number;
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
  userEmail: string;
};

export type UpsertTemplateChannelBody = {
  type: string;
  target: string;
  label?: string | null;
};
