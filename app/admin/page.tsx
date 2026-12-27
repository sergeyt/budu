import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { placeHistory } from "@/lib/places";
import { prisma } from "@/lib/prisma";
import { UserRole } from "@/types/model";
import AdminHomeClient from "@/components/AdminHomeClient";

export const dynamic = "force-dynamic";

/**
 * Admin landing: lists every place the signed-in user can manage.
 *
 * - SUPERADMIN sees all places, archived ones too.
 * - Regular users only see places where they're in PlaceAdmin.
 * - Unauthenticated → redirected home.
 */
export default async function AdminHome() {
  const session = await auth();
  const user = session?.user;
  if (!user?.id) {
    redirect("/");
  }

  const isSuper = user.role === UserRole.SUPERADMIN;
  const places = isSuper
    ? await prisma.place.findMany({ orderBy: { name: "asc" } })
    : (
        await prisma.placeAdmin.findMany({
          where: { user_id: user.id, place: { archived_at: null } },
          include: { place: true },
          orderBy: { place: { name: "asc" } },
        })
      ).map((row) => row.place);

  const used = isSuper
    ? await prisma.place.findMany({
        where: placeHistory,
        select: { id: true },
      })
    : [];
  const usedIds = new Set(used.map((p) => p.id));

  return (
    <AdminHomeClient
      isSuperAdmin={isSuper}
      places={places.map((p) => ({
        id: p.id,
        name: p.name,
        timezone: p.timezone,
        archived: p.archived_at !== null,
        hasHistory: usedIds.has(p.id),
      }))}
    />
  );
}
