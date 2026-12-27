import { listBookablePlaces } from "@/lib/bookings";
import { botRoute } from "@/lib/bot-api-route";

/** Places whose online booking is on, with the days they offer. */
export const GET = botRoute(async () => await listBookablePlaces());
