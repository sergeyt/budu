import { redirect } from "next/navigation";

/** Bookings are in the calendar now; the bot and old links still come here. */
export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const { id } = await params;
  const { date } = await searchParams;
  redirect(
    `/admin/places/${encodeURIComponent(id)}/calendar${
      typeof date === "string" ? `?date=${encodeURIComponent(date)}` : ""
    }`,
  );
}
