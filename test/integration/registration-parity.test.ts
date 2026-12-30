import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", async () => {
  const { userALS } = await import("./helpers/auth");
  return {
    requireUser: async () => ({
      session: null,
      userId: userALS.getStore()?.user_id,
    }),
  };
});

vi.mock("@/lib/notifications/notify", () => ({
  notifyEventChange: async () => {},
}));

import {
  DELETE as webDELETE,
  POST as webPOST,
} from "@/app/api/events/[id]/register/route";
import { GET as participantsGET } from "@/app/api/events/[id]/participants/route";
import {
  DELETE as botDELETE,
  POST as botPOST,
} from "@/app/api/internal/bot/events/[id]/register/route";
import {
  DELETE as miniDELETE,
  POST as miniPOST,
} from "@/app/api/tg/events/[id]/register/route";
import {
  findNextEventForPlace,
  listEventsDueForAnnouncement,
} from "@/lib/bot/events";
import { withUser } from "./helpers/auth";
import { prisma } from "../helpers/db";
import { signInitData } from "../helpers/initData";
import { makeEvent, makeUser, makeUsers } from "../helpers/factories";

const BOT_TOKEN = "integration-bot-token";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const url = "http://localhost/api/events/x/register";

function botReq(method: string, userId: string) {
  return new NextRequest(url, {
    method,
    headers: { authorization: `Bearer ${BOT_TOKEN}` },
    body: JSON.stringify({ user_id: userId }),
  });
}

const TG_TOKEN = "123:integration";
let nextTelegramId = 7_100_000_000;

async function miniReq(method: string, userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const id = Number(user.telegram_user_id ?? nextTelegramId++);
  if (!user.telegram_user_id) {
    await prisma.user.update({
      where: { id: userId },
      data: { telegram_user_id: BigInt(id) },
    });
  }
  return new NextRequest(url, {
    method,
    headers: {
      "x-telegram-init-data": signInitData(TG_TOKEN, { id, first_name: "P" }),
    },
  });
}

const surfaces = {
  "mini app": {
    register: async (eventId: string, userId: string) =>
      miniPOST(await miniReq("POST", userId), ctx(eventId)),
    cancel: async (eventId: string, userId: string) =>
      miniDELETE(await miniReq("DELETE", userId), ctx(eventId)),
  },
  web: {
    register: (eventId: string, userId: string) =>
      withUser(userId, () =>
        webPOST(new NextRequest(url, { method: "POST" }), ctx(eventId)),
      ),
    cancel: (eventId: string, userId: string) =>
      withUser(userId, () =>
        webDELETE(new NextRequest(url, { method: "DELETE" }), ctx(eventId)),
      ),
  },
  bot: {
    register: (eventId: string, userId: string) =>
      botPOST(botReq("POST", userId), ctx(eventId)),
    cancel: (eventId: string, userId: string) =>
      botDELETE(botReq("DELETE", userId), ctx(eventId)),
  },
};

const statuses = async (eventId: string) =>
  Object.fromEntries(
    (await prisma.registration.findMany({ where: { event_id: eventId } })).map(
      (r) => [r.user_id, r.status],
    ),
  );

const makeCancelledEvent = () =>
  makeEvent().then((e) =>
    prisma.event.update({ where: { id: e.id }, data: { status: "CANCELLED" } }),
  );

beforeEach(() => {
  vi.stubEnv("BOT_INTERNAL_TOKEN", BOT_TOKEN);
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TG_TOKEN);
  vi.stubGlobal("fetch", async () => Response.json({ ok: true, result: {} }));
});

describe.each(["web", "bot", "mini app"] as const)(
  "registration via %s",
  (name) => {
    const { register, cancel } = surfaces[name];

    it("refuses a cancelled event", async () => {
      const event = await makeCancelledEvent();
      const user = await makeUser();

      const body = await (await register(event.id, user.id)).json();

      expect(body.code ?? body.reason).toBe("EVENT_CANCELLED");
      expect(await statuses(event.id)).toEqual({});
    });

    it("accepts a registration days before the event", async () => {
      const event = await makeEvent({
        start_at: new Date(Date.now() + 48 * 60 * 60 * 1000),
      });
      const user = await makeUser();

      const res = await register(event.id, user.id);

      expect(res.ok).toBe(true);
      expect(await statuses(event.id)).toEqual({ [user.id]: "CONFIRMED" });
    });

    it("waitlists, keeps status on a repeat, and promotes in order", async () => {
      const event = await makeEvent({ capacity: 1, reserve_capacity: 2 });
      const [a, b, c] = await makeUsers(3);
      for (const u of [a, b, c, b]) {
        await register(event.id, u.id);
      }
      expect(await statuses(event.id)).toEqual({
        [a.id]: "CONFIRMED",
        [b.id]: "RESERVED",
        [c.id]: "RESERVED",
      });

      await cancel(event.id, a.id);
      await cancel(event.id, a.id);

      expect(await statuses(event.id)).toEqual({
        [b.id]: "CONFIRMED",
        [c.id]: "RESERVED",
      });
    });
  },
);

describe("no promotion once nobody can play", () => {
  it.each([
    ["cancelled", { status: "CANCELLED" as const }],
    ["already started", { start_at: new Date(Date.now() - 60_000) }],
  ])("when the event is %s", async (_name, data) => {
    const event = await makeEvent({ capacity: 1, reserve_capacity: 2 });
    const [a, b] = await makeUsers(2);
    await surfaces.bot.register(event.id, a.id);
    await surfaces.bot.register(event.id, b.id);
    await prisma.event.update({ where: { id: event.id }, data });

    await surfaces.bot.cancel(event.id, a.id);

    expect(await statuses(event.id)).toEqual({ [b.id]: "RESERVED" });
  });
});

describe("participant responses", () => {
  async function telegramUser() {
    const user = await makeUser({ name: "Nino", password_hash: "hash" });
    return prisma.user.update({
      where: { id: user.id },
      data: {
        telegram_user_id: BigInt("7000000001"),
        telegram_username: "nino",
      },
    });
  }

  it("lets a Telegram user register and cancel on the web", async () => {
    const event = await makeEvent({ capacity: 5 });
    const user = await telegramUser();

    const reg = await surfaces.web.register(event.id, user.id);
    expect(reg.status).toBe(201);
    expect((await reg.json()).regs[0].user.name).toBe("Nino");

    const can = await surfaces.web.cancel(event.id, user.id);
    expect(can.status).toBe(200);
    expect((await can.json()).regs).toEqual([]);
  });

  it("exposes only public fields without sign-in", async () => {
    const event = await makeEvent({ capacity: 5 });
    const user = await telegramUser();
    await surfaces.bot.register(event.id, user.id);

    const res = await participantsGET(new NextRequest(url), ctx(event.id));
    const [row] = await res.json();

    expect(row).toEqual({
      id: expect.any(String),
      user_id: user.id,
      status: "CONFIRMED",
      created_at: expect.any(String),
      user: { name: "Nino", image: null },
    });
  });

  it("does not fall back to an email as the display name", async () => {
    const event = await makeEvent();
    const user = await makeUser({ email: "private@test.local" });
    await prisma.user.update({ where: { id: user.id }, data: { name: null } });
    await surfaces.bot.register(event.id, user.id);

    const res = await participantsGET(new NextRequest(url), ctx(event.id));

    expect(await res.text()).not.toContain("private@test.local");
  });
});

describe("cancelled events in announcements", () => {
  it("are neither due nor picked as the next event", async () => {
    const event = await makeCancelledEvent();
    expect(await listEventsDueForAnnouncement()).toEqual([]);
    expect(await findNextEventForPlace(event.place_id)).toBeNull();
  });
});
