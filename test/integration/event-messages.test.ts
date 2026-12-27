import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", () => ({
  requireUser: async () => ({ session: null, userId: "admin" }),
  isSuperAdmin: async () => true,
  isPlaceAdmin: async () => false,
}));
vi.mock("@/lib/locale", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = {
    ru: (await import("../../messages/ru.json")).default,
    en: (await import("../../messages/en.json")).default,
  };
  return {
    getTranslations: async (
      _req: Request,
      namespace: "notifications",
      locale: "ru" | "en" = "ru",
    ) => createTranslator({ locale, messages: messages[locale], namespace }),
  };
});

import { POST as cancelPOST } from "@/app/api/events/[id]/cancel/route";
import { PATCH } from "@/app/api/events/[id]/route";
import { materializeUpcoming } from "@/lib/bot/materialize";
import { localTimeToDate } from "@/lib/templates";
import { flushAfter } from "./helpers/after";
import { prisma } from "../helpers/db";
import { makeEvent, makePlace, makeUser } from "../helpers/factories";

const CHAT = "-1001";
const TELEGRAM_BASE = 7_300_000_000;
/** 19:00 in Tbilisi. */
const BEFORE = new Date("2030-01-08T15:00:00Z");

let sent: { chat_id: string; text: string }[];
let blocked: string | null;

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
  sent = [];
  blocked = null;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.chat_id === blocked) {
      return Response.json({ ok: false, error_code: 403 });
    }
    sent.push(body);
    return Response.json({ ok: true, result: {} });
  });
});

afterEach(async () => {
  await flushAfter();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const patch = async (id: string, body: object) => {
  const res = await PATCH(
    new NextRequest("http://localhost/x", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
  await flushAfter();
  return { status: res.status, body: await res.json() };
};

/** An event in Tbilisi with a confirmed and a waiting player. */
async function eventWithPlayers() {
  const event = await makeEvent({
    title: "Friday",
    start_at: BEFORE,
    capacity: 1,
  });
  await prisma.place.update({
    where: { id: event.place_id },
    data: {
      timezone: "Asia/Tbilisi",
      channels: { create: { type: "TELEGRAM", target: CHAT } },
    },
  });
  for (const [i, status] of (["CONFIRMED", "RESERVED"] as const).entries()) {
    const { id } = await makeUser();
    await prisma.user.update({
      where: { id },
      data: {
        telegram_user_id: BigInt(TELEGRAM_BASE + i),
        locale: i === 0 ? "en" : "ru",
      },
    });
    await prisma.registration.create({
      data: { event_id: event.id, user_id: id, status },
    });
  }
  // Signed up on the website only: there is nowhere to write to.
  await prisma.registration.create({
    data: {
      event_id: event.id,
      user_id: (await makeUser()).id,
      status: "RESERVED",
    },
  });
  return event;
}

const [FIRST, SECOND] = [String(TELEGRAM_BASE), String(TELEGRAM_BASE + 1)];
const chats = () => sent.map((m) => m.chat_id).sort();

describe("changing the start time", () => {
  it("reads the venue's time and tells the chat and every player once", async () => {
    const event = await eventWithPlayers();
    const { status, body } = await patch(event.id, {
      start_at: "2030-01-09T20:30",
    });
    expect(status).toBe(200);
    expect(body.start_at).toBe("2030-01-09T16:30:00.000Z");
    expect(await prisma.registration.count()).toBe(3);

    expect(chats()).toEqual([CHAT, FIRST, SECOND]);
    for (const { text } of sent) {
      expect(text).toContain("Friday");
      expect(text).toMatch(/19:00|7:00/);
      expect(text).toMatch(/20:30|8:30/);
    }
    const to = (chat: string) => sent.find((m) => m.chat_id === chat)?.text;
    expect(to(FIRST)).toContain("start time has changed");
    expect(to(SECOND)).toContain("Время начала изменилось");
  });

  it("stays quiet when the time is the same or only the title changes", async () => {
    const event = await eventWithPlayers();
    await patch(event.id, { start_at: BEFORE.toISOString() });
    await patch(event.id, { title: "Saturday" });
    expect(sent).toEqual([]);
  });

  it("stays quiet for an event nobody has seen", async () => {
    const event = await eventWithPlayers();
    await prisma.registration.deleteMany();
    expect(
      (await patch(event.id, { start_at: "2030-01-09T20:30" })).status,
    ).toBe(200);
    expect(sent).toEqual([]);
  });

  it("sends one message to a player who also gets a place", async () => {
    const event = await eventWithPlayers();
    await patch(event.id, { start_at: "2030-01-09T20:30", capacity: 2 });
    expect(chats()).toEqual([CHAT, FIRST, SECOND]);
    const promoted = sent.find((m) => m.chat_id === SECOND)?.text;
    expect(promoted).toContain("🎉");
    expect(promoted).toContain("20:30");
  });

  it("still reaches the others when one player blocked the bot", async () => {
    const event = await eventWithPlayers();
    blocked = FIRST;
    expect(
      (await patch(event.id, { start_at: "2030-01-09T20:30" })).status,
    ).toBe(200);
    expect(chats()).toEqual([CHAT, SECOND]);
  });

  it("refuses a past or unreadable time", async () => {
    const event = await eventWithPlayers();
    expect(
      (await patch(event.id, { start_at: "2020-01-01T10:00" })).body.code,
    ).toBe("START_IN_PAST");
    expect((await patch(event.id, { start_at: "soon" })).body.code).toBe(
      "INVALID_START_AT",
    );
    const saved = await prisma.event.findUniqueOrThrow({
      where: { id: event.id },
    });
    expect(saved.start_at).toEqual(BEFORE);
    expect(sent).toEqual([]);
  });
});

describe("cancelling an event", () => {
  const cancel = async (id: string) =>
    (
      await cancelPOST(
        new NextRequest("http://localhost/x", {
          method: "POST",
          body: JSON.stringify({ reason: "No heating" }),
        }),
        { params: Promise.resolve({ id }) },
      )
    ).status;

  it("tells the chat and every player once, even when cancelled twice", async () => {
    const event = await eventWithPlayers();
    const statuses = await Promise.all([cancel(event.id), cancel(event.id)]);
    await flushAfter();
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);

    expect(chats()).toEqual([CHAT, FIRST, SECOND]);
    for (const { text } of sent) {
      expect(text).toContain("Friday");
      expect(text).toContain("No heating");
    }
    const to = (chat: string) => sent.find((m) => m.chat_id === chat)?.text;
    expect(to(FIRST)).toContain("The event is cancelled");
    expect(to(SECOND)).toContain("Событие отменено");
    expect(to(SECOND)).toContain("19:00");
    expect(await prisma.registration.count()).toBe(3);
  });

  it("still reaches the others when one player blocked the bot", async () => {
    const event = await eventWithPlayers();
    blocked = FIRST;
    expect(await cancel(event.id)).toBe(200);
    await flushAfter();
    expect(chats()).toEqual([CHAT, SECOND]);
  });
});

describe("moving an event made from a template", () => {
  it("doesn't bring the original back, and keeps two events apart", async () => {
    const place = await makePlace();
    await prisma.eventTemplate.create({
      data: {
        title: "Daily",
        place_id: place.id,
        days_of_week: [1, 2, 3, 4, 5, 6, 7],
        local_time: localTimeToDate("19:00"),
      },
    });
    const now = new Date();
    const { inserted } = await materializeUpcoming(now);
    const events = await prisma.event.findMany({
      orderBy: { start_at: "asc" },
    });
    expect(events).toHaveLength(inserted);

    const [, moved, next] = events;
    const later = new Date(moved.start_at.getTime() + 60 * 60 * 1000);
    expect(
      (await patch(moved.id, { start_at: later.toISOString() })).status,
    ).toBe(200);
    expect((await materializeUpcoming(now)).inserted).toBe(0);
    expect(await prisma.event.count()).toBe(inserted);

    expect(
      (await patch(moved.id, { start_at: next.start_at.toISOString() })).body
        .code,
    ).toBe("EVENT_TIME_TAKEN");
  });
});
