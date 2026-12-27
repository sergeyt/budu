import type { User } from "@prisma/client";

export const displayNameSelect = {
  name: true,
  telegram_first_name: true,
  telegram_username: true,
} as const;

/** Shown publicly, so it never falls back to the email. */
export function displayNameForUser(
  user: Pick<User, keyof typeof displayNameSelect>,
): string {
  return (
    user.name?.trim() ||
    user.telegram_first_name?.trim() ||
    user.telegram_username?.trim() ||
    "Anonymous"
  );
}
