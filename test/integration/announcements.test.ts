import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", async () => {
  const { userALS } = await import("./helpers/auth");
  return {
    requireUser: async () => ({
      session: null,
      userId: userALS.getStore()?.user_id,
    }),
    isSuperAdmin: async () => true,
    isPlaceAdmin: async () => false,
  };
});

vi.mock("@/lib/locale", () => ({
  getTranslations: async () => (key: string, vars?: object) =>
    `${key} ${JSON.stringify(vars ?? {})}`,
}));

import {
  DELETE as registerDELETE,
  POST as registerPOST,
} from "@/app/api/events/[id]/register/route";
import { PATCH as eventPATCH } from "@/app/api/events/[id]/route";
import { POST as cancelPOST } from "@/app/api/events/[id]/cancel/route";
import { PUT as announcementPUT } from "@/app/api/internal/bot/events/[id]/announcements/route";
import { flushAfter } from "./helpers/after";
import { withUser } from "./helpers/auth";
import { prisma } from "../helpers/db";
import { makeEvent, makeUser } from "../helpers/factories";

const CHAT = "-1001";
const keyboard = {
  inline_keyboard: [[{ text: "✅", callback_data: "v1|reg|x|sig" }]],
};
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (method: string, body?: unknown) =>
  new NextRequest("http://localhost/x", {
    method,
    headers: { authorization: "Bearer integration-bot-token" },
    body: body ? JSON.stringify(body) : undefined,
  });

type Call = { method: string; body: Record<string, unknown> };
let calls: Call[];
let telegramOk: boolean;

async function announcedEvent(ref: object = { reply_markup: keyboard }) {
  const event = await makeEvent({ title: "Friday", capacity: 5 });
  await prisma.place.update({
    where: { id: event.place_id },
    data: {
      timezone: "Asia/Tbilisi",
      channels: { create: { type: "TELEGRAM", target: CHAT } },
    },
  });
  const res = await announcementPUT(
    req("PUT", {
      chat_id: CHAT,
      message_id: 7,
      last_rendered_at: new Date().toISOString(),
      last_signature: "old",
      ...ref,
    }),
    ctx(event.id),
  );
  expect(res.status).toBe(200);
  return event;
}

beforeEach(() => {
  vi.stubEnv("BOT_INTERNAL_TOKEN", "integration-bot-token");
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
  calls = [];
  telegramOk = true;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({
      method: url.split("/").at(-1) ?? "",
      body: JSON.parse(String(init.body)),
    });
    return Response.json(
      telegramOk
        ? { ok: true, result: {} }
        : { ok: false, error_code: 400, description: "chat not found" },
    );
  });
});

afterEach(async () => {
  await flushAfter();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("web changes update the Telegram announcement", () => {
  it("edits the existing message on sign-up and cancellation", async () => {
    const event = await announcedEvent();
    const user = await makeUser({ name: "Nino" });

    await withUser(user.id, () => registerPOST(req("POST"), ctx(event.id)));
    await flushAfter();
    await withUser(user.id, () => registerDELETE(req("DELETE"), ctx(event.id)));
    await flushAfter();

    expect(calls.map((c) => c.method)).toEqual([
      "editMessageText",
      "editMessageText",
    ]);
    expect(calls[0].body).toMatchObject({
      chat_id: CHAT,
      message_id: 7,
      reply_markup: keyboard,
    });
    expect(calls[0].body.text).toContain("Nino");
    expect(calls[1].body.text).not.toContain("Nino");
  });

  it("leaves older announcements without saved buttons to the bot", async () => {
    const event = await announcedEvent({});
    const user = await makeUser();
    await withUser(user.id, () => registerPOST(req("POST"), ctx(event.id)));
    await flushAfter();
    expect(calls).toEqual([]);
  });

  it("keeps the registration when Telegram fails", async () => {
    telegramOk = false;
    const event = await announcedEvent();
    const user = await makeUser();
    const res = await withUser(user.id, () =>
      registerPOST(req("POST"), ctx(event.id)),
    );
    await flushAfter();
    expect(res.status).toBe(201);
    expect(calls).toHaveLength(1);
    expect(await prisma.registration.count()).toBe(1);
  });

  it("shows an edited title", async () => {
    const event = await announcedEvent();
    await eventPATCH(req("PATCH", { title: "Saturday" }), ctx(event.id));
    await flushAfter();
    expect(calls).toHaveLength(1);
    expect(calls[0].body.text).toContain("Saturday");
  });

  it("marks a cancelled event and posts the notice in venue time", async () => {
    const event = await announcedEvent();
    await prisma.event.update({
      where: { id: event.id },
      data: { start_at: new Date("2027-01-08T15:00:00Z") },
    });
    await cancelPOST(req("POST", { reason: "No heating" }), ctx(event.id));
    await flushAfter();

    const edit = calls.find((c) => c.method === "editMessageText");
    expect(edit?.body.text).toContain("отменено");
    expect(edit?.body.reply_markup).toBeUndefined();
    const notice = calls.find((c) => c.method === "sendMessage");
    expect(notice?.body.text).toContain("19:00");
    expect(calls).toHaveLength(2);
  });
});
