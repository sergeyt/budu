import type { User } from "@prisma/client";

export const displayNameSelect = {
  name: true,
  telegramFirstName: true,
  telegramUsername: true,
} as const;

/** Shown publicly, so it never falls back to the email. */
export function displayNameForUser(
  user: Pick<User, keyof typeof displayNameSelect>,
): string {
  return (
    user.name?.trim() ||
    user.telegramFirstName?.trim() ||
    user.telegramUsername?.trim() ||
    "Anonymous"
  );
}
