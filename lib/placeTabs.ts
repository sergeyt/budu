export type PlaceTab = "calendar" | "booking" | "my";

/** Tabs of a place on the website. */
export function placeTabHrefs(
  place: { id: string; booking_enabled: boolean },
  signedIn: boolean,
): Partial<Record<PlaceTab, string>> {
  const base = `/places/${place.id}`;
  return {
    calendar: `${base}/calendar`,
    ...(place.booking_enabled && { booking: `${base}/booking` }),
    ...(signedIn && { my: `${base}/my` }),
  };
}
