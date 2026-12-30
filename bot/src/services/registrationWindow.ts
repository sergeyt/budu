/**
 * Mirrors `canRegisterNow` from `lib/util.ts` in the Next app.
 * Registration is open until the event starts.
 */
export function canRegisterNow(startAt: Date, now: Date = new Date()): boolean {
  return now < startAt;
}
