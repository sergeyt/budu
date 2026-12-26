import { prisma } from "@/lib/prisma";
import { displayNameForUser, displayNameSelect } from "@/lib/bot/participants";

/**
 * Canonical participants query: confirmed list first (ordered by signup
 * time), reserved list second (also ordered by signup time). Used by both
 * GET /api/events/:id/participants and POST/DELETE on the register route
 * so clients can update local state from a single response.
 *
 * Served without sign-in: return public fields only.
 */
export async function fetchParticipants(eventId: string) {
  const regs = await prisma.registration.findMany({
    where: { eventId },
    include: { user: { select: { ...displayNameSelect, image: true } } },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
  });
  return regs.map((r) => ({
    id: r.id,
    userId: r.userId,
    status: r.status,
    createdAt: r.createdAt,
    user: { name: displayNameForUser(r.user), image: r.user.image },
  }));
}
