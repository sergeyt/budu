import { hashPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/types/model";
import {
  makeEvent,
  makePlace,
  makePlaceAdmin,
  makeUser,
} from "../../test/helpers/factories";

export const E2E_PLAYER = {
  username: "testuser",
  password: "testuser",
} as const;
export const E2E_ADMIN = {
  username: "testadmin",
  password: "testadmin",
} as const;
export const E2E_SUPERADMIN = {
  username: "testsuperadmin",
  password: "testsuperadmin",
} as const;

export type SeedOptions = {
  capacity?: number | null;
  reserveCapacity?: number | null;
  /** Extra confirmed registration so the next player hits the waitlist. */
  fillConfirmed?: boolean;
};

export async function seedE2e(opts: SeedOptions = {}) {
  const place = await makePlace({ name: "E2E Club" });
  const event = await makeEvent({
    place_id: place.id,
    title: "E2E Session",
    capacity: opts.capacity ?? 10,
    reserve_capacity: opts.reserveCapacity ?? 5,
  });

  const [userHash, adminHash, superHash] = await Promise.all([
    hashPassword(E2E_PLAYER.password),
    hashPassword(E2E_ADMIN.password),
    hashPassword(E2E_SUPERADMIN.password),
  ]);

  const [testuser, testadmin] = await Promise.all([
    makeUser({
      username: E2E_PLAYER.username,
      name: "Test User",
      password_hash: userHash,
    }),
    makeUser({
      username: E2E_ADMIN.username,
      name: "Test Admin",
      password_hash: adminHash,
    }),
    makeUser({
      username: E2E_SUPERADMIN.username,
      name: "Test Super Admin",
      password_hash: superHash,
      role: UserRole.SUPERADMIN,
    }),
  ]);
  await makePlaceAdmin(testadmin.id, place.id);

  if (opts.fillConfirmed) {
    const dummy = await makeUser({ name: "Dummy Confirmed" });
    await prisma.registration.create({
      data: {
        user_id: dummy.id,
        event_id: event.id,
        status: "CONFIRMED",
      },
    });
  }

  return { place, event, testuser, testadmin };
}
