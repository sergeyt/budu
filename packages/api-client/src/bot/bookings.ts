import type { ApiClient } from "../client";
import type {
  CreateBookingBody,
  DaySlots,
  OwnPlans,
  PlayerBooking,
} from "../types/web";

const PREFIX = "/api/internal/bot/bookings";

/** Dates are "YYYY-MM-DD" at the place. */
export type BookablePlace = {
  id: string;
  name: string;
  first_date: string;
  last_date: string;
};

export type BotDaySlots = DaySlots & { place_id: string; place_name: string };

export function createBotBookingsApi(client: ApiClient) {
  return {
    places: () => client.fetch<BookablePlace[]>(`${PREFIX}/places`),
    /** Slots at a place, or at the place of a table. */
    slots: (
      where: { place_id: string } | { resource_id: string },
      date: string,
    ) =>
      client.fetch<BotDaySlots>(
        `${PREFIX}/slots?${new URLSearchParams({ ...where, date })}`,
      ),
    mine: (userId: string) =>
      client.fetch<OwnPlans>(
        `${PREFIX}?${new URLSearchParams({ user_id: userId })}`,
      ),
    book: (userId: string, body: CreateBookingBody) =>
      client.fetch<PlayerBooking>(PREFIX, {
        method: "POST",
        body: { ...body, user_id: userId },
      }),
    cancel: (userId: string, bookingId: string) =>
      client.fetch<{ ok: true }>(`${PREFIX}/${bookingId}`, {
        method: "DELETE",
        body: { user_id: userId },
      }),
  };
}
