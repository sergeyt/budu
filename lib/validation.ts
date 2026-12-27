import { z } from "zod";
import { locales } from "@/i18n/routing";
import { ChannelType } from "@/types/model";

// Opened as a link from the place picker.
const mapLink = z.url({ protocol: /^https?$/ });

export const CreatePlace = z.object({
  name: z.string().trim().min(1),
  location: mapLink.optional().nullable(),
  description: z.string().optional().nullable(),
  info_url: z.url().optional().nullable(),
  // Required: a silent default would shift every event of the place.
  timezone: z.string().min(1),
});

export const UpdatePlace = z.object({
  name: z.string().trim().min(1).optional(),
  location: mapLink.optional().nullable(),
  description: z.string().optional().nullable(),
  info_url: z.url().optional().nullable(),
  // IANA zone (e.g. "Europe/Moscow"). Validated by the runtime via
  // Intl.DateTimeFormat in the API handler — zod can't statically check it.
  timezone: z.string().min(1).optional(),
});

export const AddPlaceAdmin = z.object({
  user_email: z.email(),
});

export const CreateEvent = z.object({
  place_id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().nullable(),
  start_at: z.string().min(1), // ISO or datetime-local string
  capacity: z.number().int().nonnegative().nullable().optional(),
  reserve_capacity: z.number().int().nonnegative().nullable().optional(),
  chat_id: z.string().min(1).optional().nullable(),
});

export const SuperAdminAction = z.object({
  type: z.enum(["reuse_event", "telegram_link"]),
});

const HHMM = /^([01]?\d|2[0-3]):[0-5]\d$/;
const localTime = z.string().regex(HHMM, "expected HH:MM (24h)");

/**
 * Shared shape of all the user-editable fields on `EventTemplate`. Create
 * and Update reuse it via .pick/partial so the form schema is a single
 * source of truth.
 */
const EventTemplateBase = z.object({
  title: z.string().min(1),
  description: z.string().nullish(),
  info_url: z.url().nullish(),
  // ISO 1 = Mon … 7 = Sun. Materializer + lib/templates.ts use the same.
  days_of_week: z
    .array(z.number().int().min(1).max(7))
    .min(1)
    .transform((days) => [...new Set(days)].sort()),
  local_time: localTime,
  duration_minutes: z.number().int().min(1).nullish(),
  capacity: z.number().int().nonnegative().nullish(),
  reserve_capacity: z.number().int().nonnegative().nullish(),
  // Default 24h; 0 = post the moment we materialize. UpperBound: 30d keeps
  // a typo from announcing a 19:00 event nine years early.
  announce_offset_minutes: z
    .number()
    .int()
    .min(0)
    .max(60 * 24 * 30)
    .optional(),
  enabled: z.boolean().optional(),
});

export const CreateEventTemplate = EventTemplateBase;
export const UpdateEventTemplate = EventTemplateBase.partial();

export const UpsertTemplateChannel = z.object({
  type: z.nativeEnum(ChannelType),
  target: z.string().min(1),
  label: z.string().nullish(),
});

export const UpdateEvent = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullish(),
  info_url: z.url().nullish(),
  start_at: z.string().min(1).optional(),
  duration_minutes: z.number().int().min(1).nullish(),
  capacity: z.number().int().nonnegative().nullish(),
  reserve_capacity: z.number().int().nonnegative().nullish(),
});

export const CancelEvent = z.object({
  reason: z.string().trim().min(3).max(2000),
});

export const UpdatePreferences = z.object({
  locale: z.enum(locales),
});

export const PasswordLogin = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
});
