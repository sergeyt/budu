import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/types/model";
import { errors } from "@/lib/error";
import { rejectArchived } from "@/lib/places";

export async function requireUser(params: { isSuperAdmin?: boolean } = {}) {
  const { isSuperAdmin } = params;
  const session = await auth();
  const user = session?.user;
  if (!user) {
    throw errors.unauthorized();
  }
  if (isSuperAdmin && user.role !== UserRole.SUPERADMIN) {
    throw errors.superAdminRequired();
  }
  return { session, userId: user.id };
}

export async function isSuperAdmin(userId: string) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true },
  });
  return u?.role === "SUPERADMIN";
}

export async function isPlaceAdmin(userId: string, placeId: string) {
  const admin = await prisma.placeAdmin.findUnique({
    where: { user_id_place_id: { user_id: userId, place_id: placeId } },
  });
  return !!admin;
}

/** Admin calendar for this place when the user may manage it. */
export async function adminPlaceCalendarHref(
  userId: string | undefined,
  placeId: string,
): Promise<string | undefined> {
  if (!userId) {
    return undefined;
  }
  if (!(await isSuperAdmin(userId)) && !(await isPlaceAdmin(userId, placeId))) {
    return undefined;
  }
  return `/admin/places/${placeId}/calendar`;
}

/** The signed-in user, if they may manage this place. */
export async function requirePlaceManager(placeId: string) {
  const { userId } = await requireUser();
  if (!(await isSuperAdmin(userId)) && !(await isPlaceAdmin(userId, placeId))) {
    throw errors.forbidden();
  }
  await rejectArchived(placeId);
  return { userId };
}
