export type DateLike = Date | number | string;

export type Opt<T> = T | undefined | null;

export enum UserRole {
  USER = "USER",
  SUPERADMIN = "SUPERADMIN",
}

export type User = {
  id: string;
  email?: string | null;
  name?: string | null;
  image?: string | null;
  role: UserRole;
};

export type Place = {
  id: string;
  name: string;
  description?: Opt<string>;
  location?: Opt<string>;
  info_url?: Opt<string>;
  timezone: string;
  created_at: DateLike;
  updated_at: DateLike;
};

export type EventTemplate = {
  id: string;
  place_id: string;
  title: string;
  description: Opt<string>;
  info_url: Opt<string>;
  banner?: {
    id: string;
    kind: "URL" | "TELEGRAM";
    url: string | null;
  } | null;
  /** ISO 1 = Mon … 7 = Sun, sorted; all seven = every day. */
  days_of_week: number[];
  /**
   * Postgres TIME(0) surfaced by Prisma as a Date pinned to 1970-01-01
   * with the time-of-day populated. Use `dateToLocalTime` from
   * `lib/templates` to render.
   */
  local_time: DateLike;
  duration_minutes: Opt<number>;
  capacity: Opt<number>;
  reserve_capacity: Opt<number>;
  announce_offset_minutes: number;
  enabled: boolean;
  created_at: DateLike;
  updated_at: DateLike;
};

export enum RegistrationStatus {
  CONFIRMED = "CONFIRMED",
  RESERVED = "RESERVED",
}

export enum EventStatus {
  SCHEDULED = "SCHEDULED",
  CANCELLED = "CANCELLED",
}

export type Registration = {
  id: string;
  user_id: string;
  status: RegistrationStatus;
  created_at: DateLike;
  user?: { name?: string | null; email?: string | null; image?: string | null };
};

export type WorldEvent = {
  id: string;
  title: string;
  description: Opt<string>;
  start_at: DateLike;
  duration_minutes: Opt<number>;
  capacity: Opt<number>;
  reserve_capacity: Opt<number>;
  status?: EventStatus;
  cancel_reason?: Opt<string>;
  cancelled_at?: Opt<DateLike>;
  regs?: Registration[];
};

export enum ChannelType {
  TELEGRAM = "TELEGRAM",
  WHATSAPP = "WHATSAPP",
  SLACK = "SLACK",
  MAX = "MAX",
  EMAIL = "EMAIL",
  WEBHOOK = "WEBHOOK",
}
