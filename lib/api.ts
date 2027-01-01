import { ApiClient } from "@budu/api-client";
import { createBookingsApi, createWebApi } from "@budu/api-client/web";
import type { z } from "zod";
import type {
  AddPlaceAdmin,
  CreateEvent,
  CreateEventTemplate,
  CreatePlace,
  UpdateEvent,
  UpdateEventTemplate,
  UpdatePlace,
} from "@/lib/validation";
import type { loadTgCalendar } from "@/lib/tgCalendar";
import type { EventDto, ParticipantDto } from "@/lib/bot/types";
import type { Registration, RegistrationStatus } from "@/types/model";

/** Browser client — session cookies, no Bearer token. */
const client = new ApiClient({ credentials: "same-origin" });

const webApi = createWebApi(client);

/** Wire JSON matches app model shapes; assert at the boundary. */
export const api = {
  me: webApi.me,
  places: webApi.places,
  templates: webApi.templates,
  bookings: {
    ...webApi.bookings,
    leaveEvent: (id: string): Promise<unknown> => webApi.events.unregister(id),
  },
  bookingAdmin: webApi.bookingAdmin,
  events: {
    create: webApi.events.create,
    get: webApi.events.get,
    detail: webApi.events.get,
    update: webApi.events.update,
    cancel: webApi.events.cancel,
    participants: (id: string): Promise<Registration[]> =>
      webApi.events.participants(id) as Promise<Registration[]>,
    register: (id: string): Promise<RegisterResponse> =>
      webApi.events.register(id) as Promise<RegisterResponse>,
    unregister: (id: string): Promise<UnregisterResponse> =>
      webApi.events.unregister(id) as Promise<UnregisterResponse>,
  },
};

/** Mini App client — identified by Telegram's signed initData. */
export function createTgApi(initData: string) {
  const tg = new ApiClient({
    auth: { kind: "headers", headers: { "x-telegram-init-data": initData } },
  });
  const path = (id: string) => `/api/tg/events/${encodeURIComponent(id)}`;
  return {
    calendar: (placeId: string | null) =>
      tg.fetch<TgCalendarState>(
        `/api/tg/calendar${placeId ? `?place=${encodeURIComponent(placeId)}` : ""}`,
      ),
    get: (id: string) => tg.fetch<TgEventState>(path(id)),
    update: (id: string, body: UpdateTgEventBody) =>
      tg.fetch<TgEventState>(path(id), { method: "PATCH", body }),
    cancelEvent: (id: string, reason: string) =>
      tg.fetch<TgEventState>(`${path(id)}/cancel`, {
        method: "POST",
        body: { reason },
      }),
    register: (id: string) =>
      tg.fetch<TgEventState>(`${path(id)}/register`, { method: "POST" }),
    unregister: (id: string) =>
      tg.fetch<TgEventState>(`${path(id)}/register`, { method: "DELETE" }),
    bookings: {
      ...createBookingsApi(tg, {
        bookings: "/api/tg/bookings",
        mine: "/api/tg/bookings",
      }),
      leaveEvent: (id: string): Promise<unknown> =>
        tg.fetch(`${path(id)}/register`, { method: "DELETE" }),
    },
  };
}

/** What the booking screens need; the same on the website and in Telegram. */
export type BookingsApi = typeof api.bookings;

export type TgEventState = {
  event: EventDto;
  participants: ParticipantDto[];
  user_id: string | null;
  myStatus: ParticipantDto["status"] | null;
  canEdit: boolean;
  banners: Array<{
    id: string;
    kind: "URL" | "TELEGRAM";
    url: string | null;
  }>;
};

export type TgCalendarState = Awaited<ReturnType<typeof loadTgCalendar>>;

export type UpdateTgEventBody = Pick<
  z.infer<typeof UpdateEvent>,
  "title" | "description" | "start_at" | "capacity" | "banner_id" | "banner_url"
>;

export type CreateEventBody = z.infer<typeof CreateEvent>;
export type CreatePlaceBody = z.infer<typeof CreatePlace>;
export type UpdatePlaceBody = z.infer<typeof UpdatePlace>;
export type AddPlaceAdminBody = z.infer<typeof AddPlaceAdmin>;
export type CreateEventTemplateBody = z.infer<typeof CreateEventTemplate>;
export type UpdateEventTemplateBody = z.infer<typeof UpdateEventTemplate>;

export type RegisterResponse = {
  ok: true;
  status: RegistrationStatus;
  regs: Registration[];
};

export type UnregisterResponse = {
  ok: true;
  unregistered: boolean;
  promoted: boolean;
  regs: Registration[];
};

export type SuperAdminAction =
  { type: "reuse_event" } | { type: "telegram_link" };

export type TelegramLinkResponse = {
  code: string;
  instructions: string;
};

export type TemplateChannel = {
  id: string;
  template_id: string;
  type: string;
  target: string;
  label: string | null;
};

/** App-facing aliases — wire JSON is compatible with Prisma/model shapes. */
export type {
  Place,
  WorldEvent,
  EventTemplate,
  Registration,
} from "@/types/model";
