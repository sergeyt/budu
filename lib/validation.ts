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

export const DeletePlace = z.object({
  // Required when the place has events or bookings.
  confirm_name: z.string().optional(),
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

const httpsUrl = z.url({ protocol: /^https$/ }).max(2000);

const HHMM = /^([01]?\d|2[0-3]):[0-5]\d$/;
const localTime = z.string().regex(HHMM, "expected HH:MM (24h)");

// ISO 1 = Mon … 7 = Sun. Materializer + lib/templates.ts use the same.
const weekdays = z
  .array(z.number().int().min(1).max(7))
  .min(1)
  .transform((days) => [...new Set(days)].sort());

/**
 * Shared shape of all the user-editable fields on `EventTemplate`. Create
 * and Update reuse it via .pick/partial so the form schema is a single
 * source of truth.
 */
const EventTemplateBase = z.object({
  title: z.string().min(1),
  description: z.string().nullish(),
  info_url: z.url().nullish(),
  banner_id: z.string().min(1).nullish(),
  banner_url: httpsUrl.nullish(),
  days_of_week: weekdays,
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
  banner_id: z.string().min(1).nullable().optional(),
  banner_url: httpsUrl.optional(),
});

export const CreateBanner = z.object({
  url: httpsUrl,
});

export const BannerAssignment = z.union([
  z.null(),
  z.object({ id: z.string().min(1) }),
  z.object({ url: httpsUrl }),
  z.object({
    file_id: z.string().min(1).max(500),
    file_unique_id: z.string().min(1).max(500),
  }),
]);

export const UnlinkChannel = z.object({
  channel_id: z.string().min(1),
});

export const CancelEvent = z.object({
  reason: z.string().trim().min(3).max(2000),
});

export const UpdateBookingSettings = z.object({
  booking_enabled: z.boolean().optional(),
  booking_days_ahead: z.number().int().min(0).max(365).optional(),
  max_bookings_per_user: z.number().int().min(1).max(100).optional(),
  booking_cancel_cutoff_minutes: z
    .number()
    .int()
    .min(0)
    .max(60 * 24 * 30)
    .optional(),
  // The whole week; closing at or before opening means the next day.
  booking_hours: z
    .array(
      z.object({
        days_of_week: weekdays,
        opens_at: localTime,
        closes_at: localTime,
        slot_minutes: z.union([
          z.literal(30),
          z.literal(60),
          z.literal(90),
          z.literal(120),
        ]),
      }),
    )
    .max(50)
    .optional(),
});

const resourceName = z.string().trim().min(1).max(60);

export const AddResources = z.object({
  names: z.array(resourceName).min(1).max(100),
});

export const UpdateResource = z.object({
  name: resourceName.optional(),
  sort_order: z.number().int().optional(),
  active: z.boolean().optional(),
});

const bookingNote = z.string().trim().max(200);

export const CreateBooking = z.object({
  resource_id: z.string().min(1),
  start_at: z.iso.datetime({ offset: true }).transform((s) => new Date(s)),
  note: bookingNote.nullish(),
});

export const ReserveByStaff = z.object({
  type: z.enum(["STAFF", "BLOCK"]),
  resource_ids: z.array(z.string().min(1)).min(1).optional(),
  start_at: z.string().min(1), // ISO or datetime-local string
  end_at: z.string().min(1),
  // Who called, or what the time is kept for.
  note: bookingNote.min(1),
});

export const CancelByStaff = z.object({
  booking_ids: z.array(z.string().min(1)).min(1).max(100),
  reason: z.string().trim().min(1).max(2000).optional(),
});

export const UpdatePreferences = z.object({
  locale: z.enum(locales),
});

export const PasswordLogin = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(256),
});
