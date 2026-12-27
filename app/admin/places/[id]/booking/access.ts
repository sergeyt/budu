import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isPlaceAdmin, isSuperAdmin } from "@/lib/api-auth";

/** Sends away anyone who doesn't manage the place. */
export async function requirePlaceManagerPage(placeId: string) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    redirect("/");
  }
  if (!(await isSuperAdmin(userId)) && !(await isPlaceAdmin(userId, placeId))) {
    redirect("/admin");
  }
}
