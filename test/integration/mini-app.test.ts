import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", async () => {
  const { userALS } = await import("./helpers/auth");
  return {
    requireUser: async () => ({
      session: null,
      userId: userALS.getStore()?.userId,
    }),
  };
});

import { DELETE as webDELETE } from "@/app/api/events/[id]/register/route";
import { DELETE as botDELETE } from "@/app/api/internal/bot/events/[id]/register/route";
import { GET } from "@/app/api/tg/events/[id]/route";
import { DELETE, POST } from "@/app/api/tg/events/[id]/register/route";
import { flushAfter } from "./helpers/after";
import { withUser } from "./helpers/auth";
import { prisma } from "../helpers/db";
import { makeEvent, makeUser } from "../helpers/factories";
import { signInitData } from "../helpers/initData";

vi.mock("@/lib/locale", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("../../messages/ru.json")).default;
  return {
    getTranslations: async (_req: Request, namespace: "notifications") =>
      createTranslator({ locale: "ru", messages, namespace }),
  };
});

const TOKEN = "123:integration";
const NINO = { id: 7000000001, first_name: "Nino" };
const GIO = { id: 7000000002, first_name: "Gio" };
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (method: string, initData?: string) =>
  new NextRequest("http://localhost/x", {
    method,
    headers: initData ? { "x-telegram-init-data": initData } : {},
  });
const as = (method: string, user: typeof NINO) =>
  req(method, signInitData(TOKEN, user));

type Sent = { chat_id: string; text: string; reply_markup?: unknown };
let sent: Sent[];
let telegramReply: object;

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  vi.stubEnv("BOT_INTERNAL_TOKEN", "integration-bot-token");
  vi.stubEnv("AUTH_URL", "https://budu.example");
  sent = [];
  telegramReply = { ok: true, result: {} };
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return Response.json(telegramReply);
  });
});

afterEach(async () => {
  await flushAfter();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Mini App registration", () => {
  it("signs up, repeats safely, and cancels the Telegram user", async () => {
    const event = await makeEvent({ capacity: 1, reserveCapacity: 1 });
    const status = async (res: Response) => (await res.json()).myStatus;

    expect(await status(await GET(as("GET", NINO), ctx(event.id)))).toBeNull();
    expect(await prisma.user.count()).toBe(0);

    const first = await POST(as("POST", NINO), ctx(event.id));
    expect(first.status).toBe(200);
    expect(await status(first)).toBe("CONFIRMED");
    expect(await status(await POST(as("POST", NINO), ctx(event.id)))).toBe(
      "CONFIRMED",
    );
    expect(await status(await POST(as("POST", GIO), ctx(event.id)))).toBe(
      "RESERVED",
    );

    const gio = await (await GET(as("GET", GIO), ctx(event.id))).json();
    expect(gio.myStatus).toBe("RESERVED");
    expect(gio.participants).toHaveLength(2);

    const left = await (await DELETE(as("DELETE", NINO), ctx(event.id))).json();
    expect(left.myStatus).toBeNull();
    expect(left.participants).toMatchObject([
      { displayName: "Gio", status: "CONFIRMED" },
    ]);
  });

  it("rejects missing, forged, and expired sign-in data", async () => {
    const event = await makeEvent();
    const dayAgo = Math.floor(Date.now() / 1000) - 25 * 60 * 60;
    for (const initData of [
      undefined,
      signInitData("999:other-bot", NINO),
      signInitData(TOKEN, NINO, dayAgo),
    ]) {
      const res = await POST(req("POST", initData), ctx(event.id));
      expect(res.status).toBe(401);
    }
    expect(await prisma.registration.count()).toBe(0);
  });

  it("explains a refusal with a code", async () => {
    const event = await makeEvent({ capacity: 0, reserveCapacity: 0 });
    const res = await POST(as("POST", NINO), ctx(event.id));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("EVENT_AND_RESERVE_FULL");
  });
});

describe("waitlist promotion message", () => {
  async function fullEvent() {
    const event = await makeEvent({
      title: "Friday",
      capacity: 1,
      reserveCapacity: 1,
      startAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    const place = await prisma.place.update({
      where: { id: event.placeId },
      data: { timezone: "Asia/Tbilisi" },
    });
    const leaver = await makeUser({ name: "Leaver" });
    await prisma.registration.create({
      data: { eventId: event.id, userId: leaver.id },
    });
    await POST(as("POST", GIO), ctx(event.id));
    await flushAfter();
    sent = [];
    return { event, place, leaver };
  }

  it.each(["web", "bot"])("is sent once after a %s cancel", async (surface) => {
    const { event, place, leaver } = await fullEvent();
    const cancel = () =>
      surface === "web"
        ? withUser(leaver.id, () => webDELETE(req("DELETE"), ctx(event.id)))
        : botDELETE(
            new NextRequest("http://localhost/x", {
              method: "DELETE",
              headers: { authorization: "Bearer integration-bot-token" },
              body: JSON.stringify({ userId: leaver.id }),
            }),
            ctx(event.id),
          );
    await cancel();
    await cancel();
    await flushAfter();

    expect(sent).toHaveLength(1);
    expect(sent[0].chat_id).toBe(String(GIO.id));
    expect(sent[0].text).toContain("Friday");
    expect(sent[0].text).toContain(place.name);
    const time = event.startAt.toLocaleTimeString("ru-RU", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Tbilisi",
    });
    expect(sent[0].text).toContain(time);
    expect(JSON.stringify(sent[0].reply_markup)).toContain(
      `https://budu.example/tg/events/${event.id}`,
    );
  });

  it("does not undo the promotion if the player blocked the bot", async () => {
    const { event, leaver } = await fullEvent();
    telegramReply = {
      ok: false,
      error_code: 403,
      description: "Forbidden: bot can't initiate conversation with a user",
    };
    const res = await withUser(leaver.id, () =>
      webDELETE(req("DELETE"), ctx(event.id)),
    );
    await flushAfter();
    expect(res.status).toBe(200);
    expect((await prisma.registration.findFirstOrThrow()).status).toBe(
      "CONFIRMED",
    );
  });
});
