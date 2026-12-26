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
import { POST as linkCode } from "@/app/api/internal/bot/places/[id]/link-code/route";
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
    data: { telegramUserId: BigInt(id) },
  });
}

async function makeTemplate(placeId: string, extra = {}) {
  return prisma.eventTemplate.create({
    data: {
      placeId,
      title: "Daily",
      daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
      localTime: localTimeToDate("19:00"),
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
    await makeEvent({ placeId });
    await makeTemplate(placeId);
    const res = await call(adminPlace, placeId, "GET", {
      telegramUserId: String(OWNER),
    });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ isSuperAdmin: false });
    expect(res.body.events).toHaveLength(1);
    expect(res.body.templates).toHaveLength(1);

    const denied = await call(adminPlace, placeId, "GET", {
      telegramUserId: String(OTHER_ADMIN),
    });
    expect(denied.status).toBe(403);
  });

  it("lets the place's admin change places and cancel, once", async () => {
    const event = await makeEvent({ placeId, capacity: 4 });
    const telegramUserId = OWNER;
    expect(
      (
        await call(changeEvent, event.id, "PATCH", {
          telegramUserId,
          capacity: 8,
        })
      ).status,
    ).toBe(200);
    const cancel = () =>
      call(cancelEvent, event.id, "DELETE", {
        telegramUserId,
        reason: "No hall",
      });
    expect((await cancel()).status).toBe(200);
    expect((await cancel()).body.code).toBe("EVENT_CANCELLED");
    expect(
      await prisma.event.findUnique({ where: { id: event.id } }),
    ).toMatchObject({
      capacity: 8,
      status: "CANCELLED",
      cancelReason: "No hall",
    });
  });

  it("refuses an admin of another venue", async () => {
    const event = await makeEvent({ placeId, capacity: 4 });
    const template = await makeTemplate(placeId);
    const telegramUserId = OTHER_ADMIN;
    const results = await Promise.all([
      call(changeEvent, event.id, "PATCH", { telegramUserId, capacity: 8 }),
      call(cancelEvent, event.id, "DELETE", {
        telegramUserId,
        reason: "No hall",
      }),
      call(changeTemplate, template.id, "PATCH", {
        telegramUserId,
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
      call(linkCode, placeId, "POST", { telegramUserId });
    expect((await as(OWNER)).status).toBe(403);
    expect((await as(SUPER)).body.code).toEqual(expect.any(String));
  });
});

describe("creating events from templates", () => {
  const now = new Date("2026-06-15T09:00:00.000Z"); // Monday noon in Moscow

  it("creates one event per chosen day, without repeats", async () => {
    await makeTemplate(placeId, { daysOfWeek: [1, 3] });
    expect((await materializeUpcoming(now)).inserted).toBe(3);
    expect((await materializeUpcoming(now)).inserted).toBe(0);
  });

  it("creates events early enough for a long announcement lead", async () => {
    await makeTemplate(placeId, {
      daysOfWeek: [1],
      announceOffsetMinutes: 14 * 24 * 60,
    });
    await materializeUpcoming(now);
    const last = await prisma.event.findFirstOrThrow({
      orderBy: { startAt: "desc" },
    });
    expect(last.startAt.toISOString()).toBe("2026-06-29T16:00:00.000Z");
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
