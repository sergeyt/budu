import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  user: null as { id: string; role: string } | null,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => session }));
vi.mock("@/lib/locale", () => ({
  getTranslations: async () => (key: string) => key,
}));

import {
  DELETE as cancelEvent,
  PATCH as changeEvent,
} from "@/app/api/internal/bot/events/[id]/admin/route";
import { GET as adminPlace } from "@/app/api/internal/bot/places/[id]/admin/route";
import {
  GET as todayBookings,
  PATCH as setBooking,
} from "@/app/api/internal/bot/places/[id]/bookings/route";
import { POST as linkCode } from "@/app/api/internal/bot/places/[id]/link-code/route";
import { POST as acceptInvite } from "@/app/api/internal/bot/admin-invites/accept/route";
import { POST as createInvite } from "@/app/api/internal/bot/places/[id]/admin-invite/route";
import { POST as linkChat } from "@/app/api/internal/bot/places/[id]/telegram/route";
import { DELETE as unlinkChat } from "@/app/api/places/[id]/channels/route";
import { PATCH as changeTemplate } from "@/app/api/internal/bot/templates/[id]/route";
import { PATCH as savePreferences } from "@/app/api/me/preferences/route";
import { materializeUpcoming } from "@/lib/bot/materialize";
import { localTimeToDate } from "@/lib/templates";
import { UserRole } from "@/types/model";
import { prisma } from "../helpers/db";
import {
  makeEvent,
  makePlace,
  makePlaceAdmin,
  makeUser,
} from "../helpers/factories";

const TOKEN = "integration-bot-token";
const OWNER = 7_300_000_001;
const OTHER_ADMIN = 7_300_000_002;
const SUPER = 7_300_000_003;

type Handler = typeof cancelEvent;

async function call(handler: Handler, id: string, method: string, body = {}) {
  const query =
    method === "GET" ? `?${new URLSearchParams(body).toString()}` : "";
  const res = await handler(
    new NextRequest(`http://localhost/x${query}`, {
      method,
      headers: { authorization: `Bearer ${TOKEN}` },
      ...(method !== "GET" && { body: JSON.stringify(body) }),
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, body: await res.json() };
}

async function telegramUser(id: number, role?: UserRole) {
  const user = await makeUser({ role });
  return prisma.user.update({
    where: { id: user.id },
    data: { telegram_user_id: BigInt(id) },
  });
}

async function makeTemplate(placeId: string, extra = {}) {
  return prisma.eventTemplate.create({
    data: {
      place_id: placeId,
      title: "Daily",
      days_of_week: [1, 2, 3, 4, 5, 6, 7],
      local_time: localTimeToDate("19:00"),
      ...extra,
    },
  });
}

let placeId: string;

beforeEach(async () => {
  vi.stubEnv("BOT_INTERNAL_TOKEN", TOKEN);
  session.user = null;
  placeId = (await makePlace()).id;
  await makePlaceAdmin((await telegramUser(OWNER)).id, placeId);
  const elsewhere = await makePlace();
  await makePlaceAdmin((await telegramUser(OTHER_ADMIN)).id, elsewhere.id);
  await telegramUser(SUPER, UserRole.SUPERADMIN);
});

describe("bot admin actions", () => {
  it("shows a place to its admin only", async () => {
    await makeEvent({ place_id: placeId });
    await makeTemplate(placeId);
    const res = await call(adminPlace, placeId, "GET", {
      telegram_user_id: String(OWNER),
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ is_super_admin: false });
    expect(res.body.events).toHaveLength(1);
    expect(res.body.templates).toHaveLength(1);

    const denied = await call(adminPlace, placeId, "GET", {
      telegram_user_id: String(OTHER_ADMIN),
    });
    expect(denied.status).toBe(403);
  });

  it("shows today's bookings and pauses booking for its admin only", async () => {
    const table = await prisma.resource.create({
      data: { place_id: placeId, name: "Table 1" },
    });
    const now = Date.now();
    const player = await makeUser({ name: "Nino" });
    await prisma.booking.create({
      data: {
        resource_id: table.id,
        type: "PLAYER",
        user_id: player.id,
        start_at: new Date(now - 60_000),
        end_at: new Date(now + 60_000),
      },
    });

    const seen = await call(todayBookings, placeId, "GET", {
      telegram_user_id: String(OWNER),
    });
    expect(seen.body).toMatchObject({
      booking_enabled: false,
      has_tables: true,
      has_hours: false,
      bookings: [{ player_name: "Nino", resource_name: "Table 1" }],
    });
    const open = { telegram_user_id: OWNER, booking_enabled: true };
    expect((await call(setBooking, placeId, "PATCH", open)).status).toBe(200);

    const denied = await call(todayBookings, placeId, "GET", {
      telegram_user_id: String(OTHER_ADMIN),
    });
    expect(denied.status).toBe(403);
    expect(JSON.stringify(denied.body)).not.toContain("Nino");
    expect(
      (
        await call(setBooking, placeId, "PATCH", {
          telegram_user_id: OTHER_ADMIN,
          booking_enabled: false,
        })
      ).status,
    ).toBe(403);
    expect(
      await prisma.place.findUniqueOrThrow({ where: { id: placeId } }),
    ).toMatchObject({ booking_enabled: true });
  });

  it("lets the place's admin change places and cancel, once", async () => {
    const event = await makeEvent({ place_id: placeId, capacity: 4 });
    const telegramUserId = OWNER;
    expect(
      (
        await call(changeEvent, event.id, "PATCH", {
          telegram_user_id: telegramUserId,
          capacity: 8,
        })
      ).status,
    ).toBe(200);
    const cancel = () =>
      call(cancelEvent, event.id, "DELETE", {
        telegram_user_id: telegramUserId,
        reason: "No hall",
      });
    expect((await cancel()).status).toBe(200);
    expect((await cancel()).body.code).toBe("EVENT_CANCELLED");
    expect(
      await prisma.event.findUnique({ where: { id: event.id } }),
    ).toMatchObject({
      capacity: 8,
      status: "CANCELLED",
      cancel_reason: "No hall",
    });
  });

  it("refuses an admin of another venue", async () => {
    const event = await makeEvent({ place_id: placeId, capacity: 4 });
    const template = await makeTemplate(placeId);
    const telegramUserId = OTHER_ADMIN;
    const results = await Promise.all([
      call(changeEvent, event.id, "PATCH", {
        telegram_user_id: telegramUserId,
        capacity: 8,
      }),
      call(cancelEvent, event.id, "DELETE", {
        telegram_user_id: telegramUserId,
        reason: "No hall",
      }),
      call(changeTemplate, template.id, "PATCH", {
        telegram_user_id: telegramUserId,
        enabled: false,
      }),
    ]);
    expect(results.map((r) => r.status)).toEqual([403, 403, 403]);
    expect(
      await prisma.event.findUnique({ where: { id: event.id } }),
    ).toMatchObject({ capacity: 4, status: "SCHEDULED" });
    expect(
      await prisma.eventTemplate.findUnique({ where: { id: template.id } }),
    ).toMatchObject({ enabled: true });
  });

  it("gives chat link codes to super-admins only", async () => {
    const as = (telegramUserId: number) =>
      call(linkCode, placeId, "POST", { telegram_user_id: telegramUserId });
    expect((await as(OWNER)).status).toBe(403);
    expect((await as(SUPER)).body.code).toEqual(expect.any(String));
  });
});

describe("admin invites", () => {
  const NEWCOMER = 7_300_000_010;
  const invite = async (telegramUserId = OWNER) =>
    (
      await call(createInvite, placeId, "POST", {
        telegram_user_id: telegramUserId,
      })
    ).body.token as string;
  const accept = (token: string, telegramUserId: number) =>
    call(acceptInvite, "", "POST", { token, telegram_user_id: telegramUserId });
  const canManage = async (telegramUserId: number) =>
    (
      await call(adminPlace, placeId, "GET", {
        telegram_user_id: String(telegramUserId),
      })
    ).status === 200;

  it("makes a new Telegram user an admin of that place only", async () => {
    const res = await accept(await invite(), NEWCOMER);
    expect(res.body).toMatchObject({ already_admin: false });
    expect(await canManage(NEWCOMER)).toBe(true);
    expect(
      await prisma.placeAdmin.count({
        where: { user: { telegram_user_id: BigInt(NEWCOMER) } },
      }),
    ).toBe(1);
  });

  it("works for one person, even when two open it at once", async () => {
    const token = await invite();
    const results = await Promise.all([
      accept(token, NEWCOMER),
      accept(token, NEWCOMER + 1),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 404]);
    expect((await accept(token, NEWCOMER + 2)).status).toBe(404);
  });

  it("answers a repeated tap with the current status", async () => {
    const token = await invite();
    const twice = await Promise.all([
      accept(token, NEWCOMER),
      accept(token, NEWCOMER),
    ]);
    expect(twice.map((r) => r.status)).toEqual([200, 200]);
    expect((await accept(token, NEWCOMER)).body.already_admin).toBe(true);
  });

  it("is not used up when an existing admin opens it", async () => {
    const token = await invite(SUPER);
    expect((await accept(token, OWNER)).body.already_admin).toBe(true);
    expect((await accept(token, NEWCOMER)).body.already_admin).toBe(false);
  });

  it("refuses expired and made-up links", async () => {
    const token = await invite();
    await prisma.placeAdminInvite.updateMany({
      data: { expires_at: new Date(Date.now() - 1000) },
    });
    expect((await accept(token, NEWCOMER)).status).toBe(404);
    expect((await accept("made-up", NEWCOMER)).status).toBe(404);
    expect(await canManage(NEWCOMER)).toBe(false);
  });

  it("cannot be created by another venue's admin", async () => {
    const res = await call(createInvite, placeId, "POST", {
      telegram_user_id: OTHER_ADMIN,
    });
    expect(res.status).toBe(403);
    expect(await prisma.placeAdminInvite.count()).toBe(0);
  });
});

describe("creating events from templates", () => {
  const now = new Date("2026-06-15T09:00:00.000Z"); // Monday noon in Moscow

  it("creates one event per chosen day, without repeats", async () => {
    await makeTemplate(placeId, { days_of_week: [1, 3] });
    expect((await materializeUpcoming(now)).inserted).toBe(3);
    expect((await materializeUpcoming(now)).inserted).toBe(0);
  });

  it("creates events early enough for a long announcement lead", async () => {
    await makeTemplate(placeId, {
      days_of_week: [1],
      announce_offset_minutes: 14 * 24 * 60,
    });
    await materializeUpcoming(now);
    const last = await prisma.event.findFirstOrThrow({
      orderBy: { start_at: "desc" },
    });
    expect(last.start_at.toISOString()).toBe("2026-06-29T16:00:00.000Z");
  });
});

describe("saving the language", () => {
  const save = (locale: string) =>
    savePreferences(
      new NextRequest("http://localhost/x", {
        method: "PATCH",
        body: JSON.stringify({ locale }),
      }),
    );

  it("stores it on the account and in a cookie", async () => {
    const user = await makeUser();
    session.user = { id: user.id, role: "USER" };
    const res = await save("en");
    expect(res.headers.get("set-cookie")).toContain("locale=en");
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).locale,
    ).toBe("en");
  });

  it("works signed out and refuses unknown languages", async () => {
    expect((await save("en")).status).toBe(200);
    expect((await save("xx")).status).toBe(400);
  });
});

describe("linking a chat to a place", () => {
  const link = (telegramUserId: number, username?: string) =>
    call(linkChat, placeId, "POST", {
      chat_id: -100,
      label: "Family",
      username,
      telegram_user_id: telegramUserId,
    });
  const channels = () =>
    prisma.placeNotificationChannel.findMany({ where: { place_id: placeId } });

  it("is open to the place's admin only", async () => {
    expect((await link(OTHER_ADMIN)).status).toBe(403);
    expect(await channels()).toEqual([]);
    expect((await link(OWNER)).status).toBe(200);
    expect(await channels()).toMatchObject([{ target: "-100", meta: null }]);
  });

  it("keeps the username of a public chat up to date", async () => {
    await link(OWNER, "family_tt");
    expect((await channels())[0].meta).toEqual({ username: "family_tt" });
    await link(OWNER);
    expect((await channels())[0].meta).toBeNull();
  });

  it("can be undone on the web by a super-admin only", async () => {
    await link(OWNER);
    const [{ id: channelId }] = await channels();
    const unlink = async (telegramUserId: number) => {
      const user = await prisma.user.findUniqueOrThrow({
        where: { telegram_user_id: BigInt(telegramUserId) },
      });
      session.user = { id: user.id, role: user.role };
      return call(unlinkChat, placeId, "DELETE", { channel_id: channelId });
    };
    expect((await unlink(OWNER)).body.code).toBe("SUPER_ADMIN_REQUIRED");
    expect(await channels()).toHaveLength(1);
    expect((await unlink(SUPER)).body).toEqual({ removed: true });
    expect(await channels()).toEqual([]);
  });
});
