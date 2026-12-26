import { redirect } from "next/navigation";
import { PlaceForm } from "@/components/PlaceForm";
import { auth } from "@/lib/auth";
import { UserRole } from "@/types/model";

export default async function NewPlacePage() {
  const session = await auth();
  if (session?.user?.role !== UserRole.SUPERADMIN) {
    redirect("/admin");
  }
  return <PlaceForm timezones={Intl.supportedValuesOf("timeZone")} />;
}
