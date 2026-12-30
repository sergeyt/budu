import { prisma } from "@/lib/prisma";
import type { UserRole } from "@/types/model";

let userCounter = 0;
let placeCounter = 0;
let eventCounter = 0;
let resourceCounter = 0;

export async function makeUser(
  overrides: {
    email?: string;
    name?: string;
    username?: string;
    password_hash?: string;
    role?: UserRole;
  } = {},
) {
  userCounter += 1;
  return prisma.user.create({
    data: {
      email: overrides.email ?? `user-${userCounter}-${Date.now()}@test.local`,
      name: overrides.name ?? `User ${userCounter}`,
      username: overrides.username,
      password_hash: overrides.password_hash,
      role: overrides.role,
    },
  });
}

export async function makeUsers(count: number) {
  return Promise.all(Array.from({ length: count }, () => makeUser()));
}

export async function makePlace(overrides: { name?: string } = {}) {
  placeCounter += 1;
  return prisma.place.create({
    data: {
      name: overrides.name ?? `Place ${placeCounter} ${Date.now()}`,
    },
  });
}

export async function makeEvent(
  overrides: {
    place_id?: string;
    title?: string;
    start_at?: Date;
    capacity?: number | null;
    reserve_capacity?: number | null;
  } = {},
) {
  eventCounter += 1;
  const placeId = overrides.place_id ?? (await makePlace()).id;
  return prisma.event.create({
    data: {
      title: overrides.title ?? `Event ${eventCounter}`,
      // Default: starts in 1 hour so the event is still open for registration.
      start_at: overrides.start_at ?? new Date(Date.now() + 60 * 60 * 1000),
      place_id: placeId,
      capacity: overrides.capacity ?? null,
      reserve_capacity: overrides.reserve_capacity ?? null,
    },
  });
}

export async function makePlaceAdmin(userId: string, placeId: string) {
  return prisma.placeAdmin.create({
    data: { user_id: userId, place_id: placeId },
  });
}

export async function makeResource(overrides: { place_id?: string } = {}) {
  resourceCounter += 1;
  return prisma.resource.create({
    data: {
      place_id: overrides.place_id ?? (await makePlace()).id,
      name: `Table ${resourceCounter}`,
    },
  });
}
