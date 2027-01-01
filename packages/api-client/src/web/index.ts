import type { ApiClient } from "../client";
import type {
  AddPlaceAdminBody,
  BookingSettings,
  CancelBookingsBody,
  CancelEventBody,
  CreateBookingBody,
  CreateEventBody,
  CreateEventTemplateBody,
  CreatePlaceBody,
  DaySlots,
  ImportTemplatesMarkdownBody,
  ImportTemplatesMarkdownResult,
  OwnPlans,
  PlaceBookings,
  PlayerBooking,
  RegisterResponse,
  ReserveBody,
  StaffBooking,
  SuperAdminAction,
  TelegramLinkResponse,
  TemplateChannel,
  UnregisterResponse,
  UpdateBookingSettingsBody,
  UpdateEventBody,
  UpdateEventTemplateBody,
  UpdatePlaceBody,
  UpdatePreferencesBody,
  UpdateResourceBody,
  UpsertTemplateChannelBody,
  WebBanner,
  WebEvent,
  WebEventDetail,
  WebEventTemplate,
  WebPlace,
  WebRegistration,
  WebResource,
} from "../types/web";

export function createWebMeApi(client: ApiClient) {
  return {
    /** Mint a short-lived code for bot `/link_account`. */
    telegramLink: () =>
      client.fetch<TelegramLinkResponse>("/api/me/telegram-link", {
        method: "POST",
      }),
    updatePreferences: (body: UpdatePreferencesBody) =>
      client.fetch<{ ok: true }>("/api/me/preferences", {
        method: "PATCH",
        body,
      }),
  };
}

export function createWebPlacesApi(client: ApiClient) {
  return {
    list: () => client.fetch<WebPlace[]>("/api/places"),
    create: (body: CreatePlaceBody) =>
      client.fetch<WebPlace>("/api/places", { method: "POST", body }),
    update: (id: string, body: UpdatePlaceBody) =>
      client.fetch<WebPlace>(`/api/places/${id}`, { method: "PATCH", body }),
    /** A place with events or bookings also needs its name. */
    remove: (id: string, confirmName?: string) =>
      client.fetch<{ ok: true }>(`/api/places/${id}`, {
        method: "DELETE",
        body: { confirm_name: confirmName },
      }),
    archive: (id: string) =>
      client.fetch<WebPlace>(`/api/places/${id}/archive`, { method: "POST" }),
    restore: (id: string) =>
      client.fetch<WebPlace>(`/api/places/${id}/archive`, {
        method: "DELETE",
      }),
    unlinkChannel: (placeId: string, channelId: string) =>
      client.fetch<{ removed: boolean }>(`/api/places/${placeId}/channels`, {
        method: "DELETE",
        body: { channel_id: channelId },
      }),
    banners: (placeId: string) =>
      client.fetch<WebBanner[]>(`/api/places/${placeId}/banners`),
    addAdmin: (placeId: string, body: AddPlaceAdminBody) =>
      client.fetch<{ id: string; user_id: string; place_id: string }>(
        `/api/places/${placeId}/admins`,
        { method: "POST", body },
      ),
    events: (placeId: string, range?: { from: string; to: string }) => {
      const q =
        range != null
          ? `?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`
          : "";
      return client.fetch<WebEvent[]>(`/api/places/${placeId}/events${q}`);
    },
    slots: (placeId: string, date: string) =>
      client.fetch<DaySlots>(
        `/api/places/${encodeURIComponent(placeId)}/slots?date=${date}`,
      ),
    action: <T = unknown>(placeId: string, body: SuperAdminAction) =>
      client.fetch<T>(`/api/places/${placeId}/action`, {
        method: "POST",
        body,
      }),
  };
}

/**
 * A player's own bookings. The paths differ because the website
 * identifies the player by session, the Mini App by Telegram's signed initData.
 */
export function createBookingsApi(
  client: ApiClient,
  { bookings, mine }: { bookings: string; mine: string },
) {
  return {
    book: (body: CreateBookingBody) =>
      client.fetch<PlayerBooking>(bookings, { method: "POST", body }),
    cancel: (id: string) =>
      client.fetch<{ ok: true }>(`${bookings}/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    mine: () => client.fetch<OwnPlans>(mine),
  };
}

/** Table booking as managed by a place's admins. */
export function createWebBookingAdminApi(client: ApiClient) {
  const place = (id: string) => `/api/places/${id}`;
  return {
    updateSettings: (placeId: string, body: UpdateBookingSettingsBody) =>
      client.fetch<BookingSettings>(`${place(placeId)}/booking`, {
        method: "PATCH",
        body,
      }),
    addResources: (placeId: string, names: string[]) =>
      client.fetch<WebResource[]>(`${place(placeId)}/resources`, {
        method: "POST",
        body: { names },
      }),
    updateResource: (id: string, body: UpdateResourceBody) =>
      client.fetch<WebResource>(`/api/resources/${id}`, {
        method: "PATCH",
        body,
      }),
    list: (placeId: string, range: { from: string; to: string }) =>
      client.fetch<PlaceBookings>(
        `${place(placeId)}/bookings?${new URLSearchParams(range)}`,
      ),
    reserve: (placeId: string, body: ReserveBody) =>
      client.fetch<StaffBooking[]>(`${place(placeId)}/bookings`, {
        method: "POST",
        body,
      }),
    cancel: (placeId: string, body: CancelBookingsBody) =>
      client.fetch<{ cancelled_ids: string[] }>(
        `${place(placeId)}/bookings/cancel`,
        { method: "POST", body },
      ),
  };
}

export function createWebEventsApi(client: ApiClient) {
  return {
    create: (body: CreateEventBody) =>
      client.fetch<WebEvent>("/api/events", { method: "POST", body }),
    get: (id: string) => client.fetch<WebEventDetail>(`/api/events/${id}`),
    update: (id: string, body: UpdateEventBody) =>
      client.fetch<WebEvent>(`/api/events/${id}`, { method: "PATCH", body }),
    cancel: (id: string, body: CancelEventBody) =>
      client.fetch<WebEvent>(`/api/events/${id}/cancel`, {
        method: "POST",
        body,
      }),
    participants: (id: string) =>
      client.fetch<WebRegistration[]>(`/api/events/${id}/participants`),
    register: (id: string) =>
      client.fetch<RegisterResponse>(`/api/events/${id}/register`, {
        method: "POST",
      }),
    unregister: (id: string) =>
      client.fetch<UnregisterResponse>(`/api/events/${id}/register`, {
        method: "DELETE",
      }),
  };
}

export function createWebTemplatesApi(client: ApiClient) {
  return {
    list: (placeId: string) =>
      client.fetch<WebEventTemplate[]>(`/api/places/${placeId}/templates`),
    create: (placeId: string, body: CreateEventTemplateBody) =>
      client.fetch<WebEventTemplate>(`/api/places/${placeId}/templates`, {
        method: "POST",
        body,
      }),
    importMarkdown: (placeId: string, body: ImportTemplatesMarkdownBody) =>
      client.fetch<ImportTemplatesMarkdownResult>(
        `/api/places/${placeId}/templates/import`,
        { method: "POST", body },
      ),
    update: (id: string, body: UpdateEventTemplateBody) =>
      client.fetch<WebEventTemplate>(`/api/templates/${id}`, {
        method: "PATCH",
        body,
      }),
    remove: (id: string) =>
      client.fetch<{ ok: true; deleted: string }>(`/api/templates/${id}`, {
        method: "DELETE",
      }),
    channels: {
      list: (templateId: string) =>
        client.fetch<TemplateChannel[]>(
          `/api/templates/${templateId}/channels`,
        ),
      upsert: (templateId: string, body: UpsertTemplateChannelBody) =>
        client.fetch<TemplateChannel>(`/api/templates/${templateId}/channels`, {
          method: "POST",
          body,
        }),
      remove: (templateId: string, channelId: string) =>
        client.fetch<{ ok: true; deleted: string }>(
          `/api/templates/${templateId}/channels?channelId=${encodeURIComponent(
            channelId,
          )}`,
          { method: "DELETE" },
        ),
    },
  };
}

export function createWebApi(client: ApiClient) {
  return {
    me: createWebMeApi(client),
    places: createWebPlacesApi(client),
    events: createWebEventsApi(client),
    templates: createWebTemplatesApi(client),
    bookings: createBookingsApi(client, {
      bookings: "/api/bookings",
      mine: "/api/me/bookings",
    }),
    bookingAdmin: createWebBookingAdminApi(client),
  };
}

export type WebApi = ReturnType<typeof createWebApi>;

export type {
  AddPlaceAdminBody,
  BookingSettings,
  CancelBookingsBody,
  CancelEventBody,
  CreateBookingBody,
  CreateEventBody,
  CreateEventTemplateBody,
  CreatePlaceBody,
  DaySlots,
  ImportTemplatesMarkdownBody,
  ImportTemplatesMarkdownResult,
  OwnPlans,
  PlaceBookings,
  PlayerBooking,
  RegisterResponse,
  ReserveBody,
  StaffBooking,
  SuperAdminAction,
  TelegramLinkResponse,
  TemplateChannel,
  UnregisterResponse,
  UpdateBookingSettingsBody,
  UpdateEventBody,
  UpdateEventTemplateBody,
  UpdatePlaceBody,
  UpdatePreferencesBody,
  UpdateResourceBody,
  UpsertTemplateChannelBody,
  WebBanner,
  WebEvent,
  WebEventDetail,
  WebEventTemplate,
  WebPlace,
  WebRegistration,
  WebResource,
} from "../types/web";
