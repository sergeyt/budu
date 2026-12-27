import { messagePlayer } from "./player";

/** Tell a player privately that they moved up from the waitlist. */
export async function notifyPromoted(opts: {
  req: Request;
  eventId: string;
  userId: string;
}): Promise<void> {
  await messagePlayer({
    ...opts,
    text: ({ t, event, place, when, start_at: startAt }) =>
      t("promoted_dm", { event, place, when: when(startAt) }),
  });
}
