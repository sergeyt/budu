import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", async () => {
  const { userALS } = await import("./helpers/auth");
  return {
    requireUser: async () => ({
      session: null,
      userId: userALS.getStore()?.user_id,
    }),
  };
});

import { DELETE as webDELETE } from "@/app/api/events/[id]/register/route";
import { DELETE as botDELETE } from "@/app/api/internal/bot/events/[id]/register/route";
import { GET as calendarGET } from "@/app/api/tg/calendar/route";
import { POST as cancelPOST } from "@/app/api/tg/events/[id]/cancel/route";
import { GET, PATCH } from "@/app/api/tg/events/[id]/route";
import { DELETE, POST } from "@/app/api/tg/events/[id]/register/route";
import { UserRole } from "@/types/model";
import { flushAfter } from "./helpers/after";
import { withUser } from "./helpers/auth";
import { prisma } from "../helpers/db";
import {
  makeEvent,
  makePlace,
  makePlaceAdmin,
  makeUser,
} from "../helpers/factories";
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
    const event = await makeEvent({ capacity: 1, reserve_capacity: 1 });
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
      { display_name: "Gio", status: "CONFIRMED" },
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
    const event = await makeEvent({ capacity: 0, reserve_capacity: 0 });
    const res = await POST(as("POST", NINO), ctx(event.id));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("EVENT_AND_RESERVE_FULL");
  });
});

/** A user with this Telegram account; an admin of `placeId` when given. */
async function telegramUser(
  user: typeof NINO,
  { placeId, role }: { placeId?: string; role?: UserRole } = {},
) {
  const { id } = await makeUser({ name: user.first_name, role });
  await prisma.user.update({
    where: { id },
    data: { telegram_user_id: BigInt(user.id) },
  });
  if (placeId) {
    await makePlaceAdmin(id, placeId);
  }
}

describe("Mini App editing", () => {
  const send = (method: string, user: typeof NINO, body: object) =>
    new NextRequest("http://localhost/x", {
      method,
      headers: { "x-telegram-init-data": signInitData(TOKEN, user) },
      body: JSON.stringify(body),
    });
  const edit = (id: string, user: typeof NINO, body: object) =>
    PATCH(send("PATCH", user, body), ctx(id));
  const cancel = (id: string, user: typeof NINO) =>
    cancelPOST(send("POST", user, { reason: "No hall" }), ctx(id));

  it("lets the place's admin edit and cancel, once", async () => {
    const event = await makeEvent({ title: "Old", capacity: 1 });
    await telegramUser(NINO, { placeId: event.place_id });

    const seen = await (await GET(as("GET", NINO), ctx(event.id))).json();
    expect(seen.canEdit).toBe(true);

    const edited = await edit(event.id, NINO, {
      title: "New",
      start_at: "2030-01-01T19:00",
      place_id: "elsewhere",
    });
    expect(edited.status).toBe(200);
    expect((await edited.json()).event).toMatchObject({
      title: "New",
      capacity: 1,
      // 19:00 in Moscow, the place's zone.
      start_at: "2030-01-01T16:00:00.000Z",
      place_id: event.place_id,
    });

    const cancelled = await cancel(event.id, NINO);
    expect((await cancelled.json()).event.status).toBe("CANCELLED");
    expect(await prisma.event.findUnique({ where: { id: event.id } })).toEqual(
      expect.objectContaining({ cancel_reason: "No hall" }),
    );
    expect((await cancel(event.id, NINO)).status).not.toBe(200);
    expect((await edit(event.id, NINO, { title: "X" })).status).not.toBe(200);
  });

  it("lets a super-admin edit any place's event", async () => {
    const event = await makeEvent();
    await telegramUser(NINO, { role: UserRole.SUPERADMIN });
    expect((await edit(event.id, NINO, { capacity: 4 })).status).toBe(200);
  });

  it("refuses players and another place's admin", async () => {
    const event = await makeEvent({ title: "Mine" });
    await telegramUser(GIO, { placeId: (await makePlace()).id });

    // Nino has no account at all.
    for (const user of [NINO, GIO]) {
      const seen = await (await GET(as("GET", user), ctx(event.id))).json();
      expect(seen.canEdit).toBe(false);
      expect((await edit(event.id, user, { title: "Theirs" })).status).toBe(
        403,
      );
      expect((await cancel(event.id, user)).status).toBe(403);
    }
    const forged = new NextRequest("http://localhost/x", {
      method: "PATCH",
      headers: { "x-telegram-init-data": signInitData("999:other", GIO) },
      body: JSON.stringify({ title: "Theirs" }),
    });
    expect((await PATCH(forged, ctx(event.id))).status).toBe(401);
    expect(await prisma.event.findUnique({ where: { id: event.id } })).toEqual(
      expect.objectContaining({ title: "Mine", status: "SCHEDULED" }),
    );
  });

  it("gives a new place to the first player waiting", async () => {
    const event = await makeEvent({ capacity: 1, reserve_capacity: 2 });
    await telegramUser(NINO, { placeId: event.place_id });
    await POST(as("POST", NINO), ctx(event.id));
    await POST(as("POST", GIO), ctx(event.id));
    const { participants } = await (
      await edit(event.id, NINO, { capacity: 2 })
    ).json();
    expect(participants.map((p: { status: string }) => p.status)).toEqual([
      "CONFIRMED",
      "CONFIRMED",
    ]);
  });
});

describe("Mini App calendar", () => {
  const calendar = async (user: typeof NINO, placeId?: string) => {
    const res = await calendarGET(
      new NextRequest(
        `http://localhost/x${placeId ? `?place=${placeId}` : ""}`,
        { headers: { "x-telegram-init-data": signInitData(TOKEN, user) } },
      ),
      { params: Promise.resolve({}) },
    );
    return { status: res.status, body: await res.json() };
  };

  it("lists the place's coming events; cancelled ones only for its admin", async () => {
    const day = 24 * 60 * 60 * 1000;
    const a = await makePlace({ name: "A club" });
    const b = await makePlace({ name: "B club" });
    const later = await makeEvent({
      place_id: b.id,
      start_at: new Date(Date.now() + 3 * day),
    });
    const soon = await makeEvent({ place_id: b.id });
    const off = await makeEvent({
      place_id: b.id,
      start_at: new Date(Date.now() + 2 * day),
    });
    await prisma.event.update({
      where: { id: off.id },
      data: { status: "CANCELLED" },
    });
    await makeEvent({
      place_id: b.id,
      start_at: new Date(Date.now() - 2 * day),
    });
    await telegramUser(NINO, { placeId: b.id });
    await telegramUser(GIO, { placeId: a.id });
    const ids = (r: { body: { events: { id: string }[] } }) =>
      r.body.events.map((e) => e.id);

    expect(ids(await calendar(NINO, b.id))).toEqual([
      soon.id,
      off.id,
      later.id,
    ]);
    expect(ids(await calendar(GIO, b.id))).toEqual([soon.id, later.id]);

    const first = await calendar(GIO);
    expect(first.body.place.name).toBe("A club");
    expect(first.body.places).toHaveLength(2);
    expect((await calendar(GIO, "missing")).status).toBe(404);
  });
});

describe("waitlist promotion message", () => {
  async function fullEvent() {
    const event = await makeEvent({
      title: "Friday",
      capacity: 1,
      reserve_capacity: 1,
      start_at: new Date(Date.now() + 60 * 60 * 1000),
    });
    const place = await prisma.place.update({
      where: { id: event.place_id },
      data: { timezone: "Asia/Tbilisi" },
    });
    const leaver = await makeUser({ name: "Leaver" });
    await prisma.registration.create({
      data: { event_id: event.id, user_id: leaver.id },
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
              body: JSON.stringify({ user_id: leaver.id }),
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
    const time = event.start_at.toLocaleTimeString("ru-RU", {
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
