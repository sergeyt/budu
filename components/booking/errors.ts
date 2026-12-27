import { ApiError } from "@budu/api-client";

const ERROR_KEYS = {
  UNAUTHORIZED: "session_expired",
  BOOKING_CLOSED: "closed",
  SLOT_NOT_OFFERED: "slot_gone",
  SLOT_TAKEN: "slot_taken",
  BOOKING_LIMIT_REACHED: "limit_reached",
  BOOKING_CANCEL_TOO_LATE: "cancel_too_late",
} as const;

/** Message key in `booking`; an unknown failure may still have been saved. */
export function bookingErrorKey(err: unknown) {
  const code = err instanceof ApiError ? err.code : undefined;
  return code && code in ERROR_KEYS
    ? ERROR_KEYS[code as keyof typeof ERROR_KEYS]
    : "unconfirmed";
}
