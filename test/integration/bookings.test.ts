import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  user: null as { id: string; role: string } | null,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => session }));
vi.mock("@/lib/locale", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("../../messages/ru.json")).default;
  return {
    getTranslations: async (_req: Request, namespace: "notifications") =>
      createTranslator({ locale: "ru", messages, namespace }),
  };
});

import { DELETE as cancelOwn } from "@/app/api/bookings/[id]/route";
import { POST as book } from "@/app/api/bookings/route";
import { POST as cancelEvent } from "@/app/api/events/[id]/cancel/route";
import { PATCH as editEvent } from "@/app/api/events/[id]/route";
import { POST as createEvent } from "@/app/api/events/route";
import { GET as mine } from "@/app/api/me/bookings/route";
import {
  GET as settings,
  PATCH as setSettings,
} from "@/app/api/places/[id]/booking/route";
import { POST as cancelStaff } from "@/app/api/places/[id]/bookings/cancel/route";
import {
  GET as dayView,
  POST as reserve,
} from "@/app/api/places/[id]/bookings/route";
import { GET as calendar } from "@/app/api/places/[id]/calendar/events/route";
import { POST as addResources } from "@/app/api/places/[id]/resources/route";
import { PATCH as setPlace } from "@/app/api/places/[id]/route";
import { GET as slots } from "@/app/api/places/[id]/slots/route";
import { PATCH as setResource } from "@/app/api/resources/[id]/route";
import { DELETE as tgCancel } from "@/app/api/tg/bookings/[id]/route";
import { GET as tgMine, POST as tgBook } from "@/app/api/tg/bookings/route";
import {
  GET as botMine,
  POST as botBook,
} from "@/app/api/internal/bot/bookings/route";
import { DELETE as botCancel } from "@/app/api/internal/bot/bookings/[id]/route";
import { GET as botPlaces } from "@/app/api/internal/bot/bookings/places/route";
import { GET as botSlots } from "@/app/api/internal/bot/bookings/slots/route";
import { bookSlot } from "@/lib/bookings";
import { materializeUpcoming } from "@/lib/bot/materialize";
import { ApiClient } from "@budu/api-client";
import { createBotApi } from "@budu/api-client/bot";
import { flushAfter } from "./helpers/after";
import { prisma } from "../helpers/db";
import { makeEvent, makePlaceAdmin, makeUser } from "../helpers/factories";
import { signInitData } from "../helpers/initData";

// Monday, 12:00 in Tbilisi.
const NOW = new Date("2027-01-11T08:00:00Z");
const at = (hour: number, day = 11) =>
  new Date(Date.UTC(2027, 0, day, hour - 4)).toISOString();

type Handler = (
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> },
) => Promise<Response>;

async function call(handler: unknown, id: string, body?: object, query = "") {
  const res = await (handler as Handler)(
    new NextRequest(`http://localhost/x${query}`, {
      method: body ? "POST" : "GET",
      body: body && JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, body: await res.json() };
}

const signIn = (user: { id: string; role: string } | null) => {
  session.user = user;
};

/** A club with two tables, open 10:00-22:00, and its signed-in admin. */
async function openClub() {
  const place = await prisma.place.create({
    data: { name: "Club", timezone: "Asia/Tbilisi" },
  });
  const admin = await makeUser({ name: "Owner" });
  await makePlaceAdmin(admin.id, place.id);
  signIn(admin);
  const added = await call(addResources, place.id, {
    names: ["Table 1", "Table 2"],
  });
  expect(added.status).toBe(201);
  const saved = await call(setSettings, place.id, {
    booking_enabled: true,
    booking_hours: [
      {
        days_of_week: [1, 2, 3, 4, 5, 6, 7],
        opens_at: "10:00",
        closes_at: "22:00",
        slot_minutes: 60,
      },
    ],
  });
  expect(saved.status).toBe(200);
  const [first, second] = added.body.map((r: { id: string }) => r.id);
  return { place, admin, first, second };
}

const slot = (resourceId: string, hour: number, day?: number) => ({
  resource_id: resourceId,
  start_at: at(hour, day),
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(async () => {
  await flushAfter();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("booking a slot", () => {
  it("gives one of 20 players the slot and the rest a clear answer", async () => {
    const { first } = await openClub();
    const players = await Promise.all(
      Array.from({ length: 20 }, () => makeUser()),
    );
    const results = await Promise.allSettled(
      players.map((p) =>
        bookSlot(p.id, { resource_id: first, start_at: new Date(at(18)) }),
      ),
    );
    const refused = results.flatMap((r) =>
      r.status === "rejected" ? [r.reason.code] : [],
    );
    expect(refused).toEqual(Array(19).fill("SLOT_TAKEN"));
    expect(await prisma.booking.count()).toBe(1);
  });

  it("returns the same booking for a repeated tap", async () => {
    const { first } = await openClub();
    signIn(await makeUser());
    const taps = await Promise.all(
      [1, 2, 3].map(() => call(book, "", slot(first, 18))),
    );
    expect(taps.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(new Set(taps.map((r) => r.body.id)).size).toBe(1);
    expect(taps[0].body).toMatchObject({
      resource_name: "Table 1",
      start_at: at(18),
      end_at: at(19),
    });
  });

  it("holds the limit under simultaneous requests", async () => {
    const { place, first } = await openClub();
    await call(setSettings, place.id, { max_bookings_per_user: 2 });
    signIn(await makeUser());
    const results = await Promise.all(
      [14, 15, 16, 17, 18].map((hour) => call(book, "", slot(first, hour))),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(results.find((r) => r.status !== 200)?.body).toMatchObject({
      code: "BOOKING_LIMIT_REACHED",
      details: { limit: 2 },
    });
  });

  it("refuses times that are not offered", async () => {
    const { first } = await openClub();
    signIn(await makeUser());
    const refused = [
      slot(first, 11), // past
      slot(first, 22), // closed
      { resource_id: first, start_at: at(18).replace(":00:00", ":30:00") },
      slot(first, 18, 26), // more than 14 days ahead
    ];
    for (const body of refused) {
      const res = await call(book, "", body);
      expect(res.body.code).toBe("SLOT_NOT_OFFERED");
    }
    expect((await call(book, "", slot(first, 18, 25))).status).toBe(200);
  });

  it("stops when booking is paused or the table is off", async () => {
    const { place, admin, first, second } = await openClub();
    await call(setResource, second, { active: false });
    const player = await makeUser();
    signIn(player);
    expect((await call(book, "", slot(second, 18))).body.code).toBe(
      "BOOKING_CLOSED",
    );
    const kept = await call(book, "", slot(first, 18));

    signIn(admin);
    await call(setSettings, place.id, { booking_enabled: false });
    signIn(player);
    expect((await call(book, "", slot(first, 19))).body.code).toBe(
      "BOOKING_CLOSED",
    );
    expect((await call(cancelOwn, kept.body.id)).status).toBe(200);
  });

  it("needs a signed-in user", async () => {
    const { first } = await openClub();
    signIn(null);
    expect((await call(book, "", slot(first, 18))).status).toBe(401);
  });
});

describe("booking in the Mini App", () => {
  const TOKEN = "123:integration";
  const NINO = { id: 7000000001, first_name: "Nino" };
  const GIO = { id: 7000000002, first_name: "Gio" };

  async function tg(
    handler: unknown,
    user: typeof NINO | null,
    id = "",
    body?: object,
  ) {
    const res = await (handler as Handler)(
      new NextRequest("http://localhost/x", {
        method: body ? "POST" : "GET",
        body: body && JSON.stringify(body),
        headers: user
          ? { "x-telegram-init-data": signInitData(TOKEN, user) }
          : {},
      }),
      { params: Promise.resolve({ id }) },
    );
    return { status: res.status, body: await res.json() };
  }

  beforeEach(() => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", TOKEN);
  });

  it("follows the website's rules for the same player", async () => {
    const { place, first } = await openClub();
    await call(setSettings, place.id, { max_bookings_per_user: 1 });
    const booked = await tg(tgBook, NINO, "", slot(first, 18));
    expect(booked.status).toBe(200);
    expect(booked.body.cancel_until).toBe(at(16));

    const player = await prisma.user.findUniqueOrThrow({
      where: { telegram_user_id: BigInt(NINO.id) },
    });
    signIn(player);
    // A repeated tap on the other surface returns the same booking.
    expect((await call(book, "", slot(first, 18))).body.id).toBe(
      booked.body.id,
    );
    expect((await call(book, "", slot(first, 19))).body.code).toBe(
      "BOOKING_LIMIT_REACHED",
    );
    expect((await tg(tgBook, NINO, "", slot(first, 19))).body.code).toBe(
      "BOOKING_LIMIT_REACHED",
    );

    const event = await makeEvent({
      place_id: place.id,
      title: "Cup",
      start_at: new Date(at(20)),
    });
    await prisma.registration.create({
      data: { user_id: player.id, event_id: event.id, status: "RESERVED" },
    });
    const plans = await tg(tgMine, NINO);
    expect(plans.body).toMatchObject({
      bookings: [{ id: booked.body.id }],
      events: [{ id: event.id, title: "Cup", status: "RESERVED" }],
    });
    expect((await call(mine, "")).body).toEqual(plans.body);
  });

  it("lets only the player see and cancel a booking", async () => {
    const { first } = await openClub();
    const { body: booking } = await tg(tgBook, NINO, "", slot(first, 18));

    expect((await tg(tgCancel, GIO, booking.id)).body.code).toBe(
      "BOOKING_NOT_FOUND",
    );
    expect((await tg(tgMine, GIO)).body).toEqual({ bookings: [], events: [] });
    for (const denied of [
      await tg(tgMine, null),
      await tg(tgBook, null, "", slot(first, 19)),
      await tg(tgCancel, null, booking.id),
    ]) {
      expect(denied.status).toBe(401);
    }

    expect((await tg(tgCancel, NINO, booking.id)).status).toBe(200);
    expect((await tg(tgMine, NINO)).body.bookings).toEqual([]);
  });
});

describe("booking in the bot", () => {
  const TOKEN = "integration-bot-token";

  /** The bot's own client, calling the routes without a network. */
  const bot = (token = TOKEN) =>
    createBotApi(
      new ApiClient({
        baseUrl: "http://localhost",
        auth: { kind: "bearer", token },
        fetch: async (input, init) => {
          const url = new URL(String(input));
          const path = url.pathname.replace("/api/internal/bot/bookings", "");
          const id = path.slice(1);
          const post = init?.method === "POST";
          const route =
            path === ""
              ? post
                ? botBook
                : botMine
              : path === "/places"
                ? botPlaces
                : path === "/slots"
                  ? botSlots
                  : botCancel;
          return await (route as unknown as Handler)(
            new NextRequest(url, {
              method: init?.method,
              headers: init?.headers,
              body: init?.body as string,
            }),
            { params: Promise.resolve({ id }) },
          );
        },
      }),
    ).bookings;

  beforeEach(() => {
    vi.stubEnv("BOT_INTERNAL_TOKEN", TOKEN);
  });

  it("shows the website's slots and follows its rules", async () => {
    const { place, first } = await openClub();
    await prisma.place.create({ data: { name: "Booking is off here" } });
    await call(setSettings, place.id, { max_bookings_per_user: 1 });
    expect(await bot().places()).toEqual([
      {
        id: place.id,
        name: "Club",
        first_date: "2027-01-11",
        last_date: "2027-01-25",
      },
    ]);

    const web = await call(slots, place.id, undefined, "?date=2027-01-11");
    const byPlace = await bot().slots({ place_id: place.id }, "2027-01-11");
    expect(byPlace).toEqual({
      place_id: place.id,
      place_name: "Club",
      ...web.body,
    });
    expect(await bot().slots({ resource_id: first }, "2027-01-11")).toEqual(
      byPlace,
    );

    const player = await makeUser();
    const booked = await bot().book(player.id, slot(first, 18));
    expect((await bot().book(player.id, slot(first, 18))).id).toBe(booked.id);
    await expect(bot().book(player.id, slot(first, 19))).rejects.toMatchObject({
      code: "BOOKING_LIMIT_REACHED",
      details: { limit: 1 },
    });
    signIn(player);
    expect((await call(mine, "")).body).toEqual(await bot().mine(player.id));

    const other = await makeUser();
    await expect(bot().book(other.id, slot(first, 18))).rejects.toMatchObject({
      code: "SLOT_TAKEN",
    });
    await expect(bot().cancel(other.id, booked.id)).rejects.toMatchObject({
      code: "BOOKING_NOT_FOUND",
    });
    await bot().cancel(player.id, booked.id);
    expect((await bot().mine(player.id)).bookings).toEqual([]);
  });

  it("is closed without the bot's token", async () => {
    const { place, first } = await openClub();
    const { id } = await makeUser();
    const stranger = bot("wrong");
    for (const request of [
      () => stranger.places(),
      () => stranger.slots({ place_id: place.id }, "2027-01-11"),
      () => stranger.mine(id),
      () => stranger.book(id, slot(first, 18)),
      () => stranger.cancel(id, "x"),
    ]) {
      await expect(request()).rejects.toMatchObject({ status: 403 });
    }
  });
});

describe("cancelling one's own booking", () => {
  it("frees the slot, repeats safely, and stops at the cutoff", async () => {
    const { first } = await openClub();
    signIn(await makeUser());
    const late = await call(book, "", slot(first, 13)); // in one hour
    const early = await call(book, "", slot(first, 14)); // in two hours

    const refused = await call(cancelOwn, late.body.id);
    expect(refused.body.code).toBe("BOOKING_CANCEL_TOO_LATE");
    expect((await call(cancelOwn, early.body.id)).status).toBe(200);
    expect((await call(cancelOwn, early.body.id)).status).toBe(200);
    expect((await call(mine, "")).body.bookings).toMatchObject([
      { id: late.body.id },
    ]);

    signIn(await makeUser());
    expect((await call(book, "", slot(first, 14))).status).toBe(200);
  });

  it("does not touch another player's booking", async () => {
    const { first } = await openClub();
    signIn(await makeUser());
    const theirs = await call(book, "", slot(first, 18));
    signIn(await makeUser());
    expect((await call(cancelOwn, theirs.body.id)).status).toBe(404);
    expect(await prisma.booking.count({ where: { status: "ACTIVE" } })).toBe(1);
  });
});

describe("free slots", () => {
  it("shows what is free without saying who booked", async () => {
    const { place, first, second } = await openClub();
    signIn(await makeUser({ name: "Nino" }));
    await call(book, "", { ...slot(first, 18), note: "with Gio" });

    signIn(null);
    const res = await call(slots, place.id, undefined, "?date=2027-01-11");
    expect(res.body.slots[0].start_at).toBe(at(13));
    expect(
      res.body.slots.find((s: { start_at: string }) => s.start_at === at(18))
        .free_resource_ids,
    ).toEqual([second]);
    expect(JSON.stringify(res.body)).not.toMatch(/Nino|Gio|user/);
  });

  it("keeps bookings when the slot length changes, and hides overlaps", async () => {
    const { place, admin, first, second } = await openClub();
    signIn(await makeUser());
    await call(book, "", slot(first, 18));
    signIn(admin);
    await call(setSettings, place.id, {
      booking_hours: [
        {
          days_of_week: [1],
          opens_at: "17:30",
          closes_at: "20:30",
          slot_minutes: 90,
        },
      ],
    });
    const res = await call(slots, place.id, undefined, "?date=2027-01-11");
    expect(
      res.body.slots.map(
        (s: { free_resource_ids: string[] }) => s.free_resource_ids,
      ),
    ).toEqual([[second], [first, second]]);
    expect(await prisma.booking.findFirst()).toMatchObject({
      start_at: new Date(at(18)),
      end_at: new Date(at(19)),
    });
  });

  it("offers nothing while booking is off", async () => {
    const { place } = await openClub();
    await call(setSettings, place.id, { booking_enabled: false });
    const res = await call(slots, place.id, undefined, "?date=2027-01-11");
    expect(res.body).toMatchObject({ booking_enabled: false, slots: [] });
  });
});

describe("the public calendar", () => {
  const busy = async (placeId: string) => {
    signIn(null);
    const res = await call(
      calendar,
      placeId,
      undefined,
      `?from=${at(0)}&to=${at(24)}`,
    );
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/Nino|Repair|Table|user/);
    return res.body.busy;
  };

  it("shows when no table is free, and nothing about who or why", async () => {
    const { place, admin, first, second } = await openClub();
    signIn(await makeUser({ name: "Nino" }));
    await call(book, "", { ...slot(first, 18), note: "Nino" });
    expect(await busy(place.id)).toEqual([]);

    signIn(admin);
    const closed = await call(reserve, place.id, {
      type: "BLOCK",
      resource_ids: [second],
      start_at: at(17),
      end_at: at(20),
      note: "Repair",
    });
    expect(closed.status).toBe(201);
    expect(await busy(place.id)).toEqual([
      { start_at: at(18), end_at: at(19) },
    ]);

    // A table that is switched off is not one a player could take.
    await prisma.resource.update({
      where: { id: first },
      data: { active: false },
    });
    expect(await busy(place.id)).toEqual([
      { start_at: at(17), end_at: at(20) },
    ]);

    signIn(admin);
    await call(setSettings, place.id, { booking_enabled: false });
    expect(await busy(place.id)).toEqual([]);
  });

  it("lists days with bookable slots in the range", async () => {
    const { place, admin, first, second } = await openClub();
    signIn(null);
    const res = await call(
      calendar,
      place.id,
      undefined,
      `?from=${at(10)}&to=${at(34)}`,
    );
    expect(res.status).toBe(200);
    const today = res.body.bookable_days.find(
      (d: { date: string }) => d.date === "2027-01-11",
    );
    expect(today).toMatchObject({
      date: "2027-01-11",
      start_at: at(13),
      slot_count: 9,
    });

    signIn(admin);
    const closed = await call(reserve, place.id, {
      type: "BLOCK",
      resource_ids: [first, second],
      start_at: at(10),
      end_at: at(22),
      note: "Closed",
    });
    expect(closed.status).toBe(201);
    signIn(null);
    const after = await call(
      calendar,
      place.id,
      undefined,
      `?from=${at(10)}&to=${at(34)}`,
    );
    expect(
      after.body.bookable_days.some(
        (d: { date: string }) => d.date === "2027-01-11",
      ),
    ).toBe(false);
  });
});

describe("staff", () => {
  const tournament = {
    type: "BLOCK",
    start_at: "2027-01-11T17:00", // the place's own time
    end_at: "2027-01-11T20:00",
    note: "Tournament",
  };

  it("keeps the whole place for an event and gives it back", async () => {
    const { place, first } = await openClub();
    const res = await call(reserve, place.id, tournament);
    expect(res.status).toBe(201);
    expect(res.body).toHaveLength(2);
    expect(res.body[0]).toMatchObject({
      start_at: at(17),
      end_at: at(20),
      note: "Tournament",
    });
    expect((await call(book, "", slot(first, 18))).body.code).toBe(
      "SLOT_TAKEN",
    );

    await call(cancelStaff, place.id, {
      booking_ids: res.body.map((b: { id: string }) => b.id),
    });
    expect((await call(book, "", slot(first, 18))).status).toBe(200);
  });

  it("reports who is in the way and blocks nothing", async () => {
    const { place, admin, first } = await openClub();
    signIn(await makeUser({ name: "Nino" }));
    await call(book, "", slot(first, 18));
    signIn(admin);
    const res = await call(reserve, place.id, tournament);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      code: "BOOKING_CONFLICT",
      details: { bookings: [{ player_name: "Nino", start_at: at(18) }] },
    });
    expect(await prisma.booking.count()).toBe(1);
  });

  it("lets only one of a booking and a block through", async () => {
    const { place, first } = await openClub();
    const results = await Promise.all([
      call(reserve, place.id, tournament),
      call(book, "", slot(first, 18)),
      call(reserve, place.id, tournament),
    ]);
    expect(results.filter((r) => r.status < 300)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
  });

  it("books by phone and sees the day with names", async () => {
    const { place, admin, first } = await openClub();
    const phone = await call(reserve, place.id, {
      type: "STAFF",
      resource_ids: [first],
      start_at: "2027-01-11T09:00", // before opening, but still going at noon
      end_at: "2027-01-11T12:30",
      note: "Dato, 555",
    });
    expect(phone.status).toBe(201);
    signIn(await makeUser({ name: "Nino" }));
    await call(book, "", slot(first, 18));
    signIn(admin);
    await makeEvent({
      place_id: place.id,
      title: "Cup",
      start_at: new Date(at(20)),
    });
    const day = await call(
      dayView,
      place.id,
      undefined,
      `?from=${at(0)}&to=${at(24)}`,
    );
    expect(day.body).toMatchObject({
      bookings: [
        { type: "STAFF", note: "Dato, 555", player_name: null },
        { type: "PLAYER", player_name: "Nino" },
      ],
      events: [
        { title: "Cup", planned: false, start_at: at(20), end_at: at(21) },
      ],
    });
  });

  it("refuses a backwards or finished range", async () => {
    const { place } = await openClub();
    for (const [start, end] of [
      ["2027-01-11T20:00", "2027-01-11T17:00"],
      ["2027-01-11T09:00", "2027-01-11T10:00"],
    ]) {
      const res = await call(reserve, place.id, {
        ...tournament,
        start_at: start,
        end_at: end,
      });
      expect(res.body.code).toBe("INVALID_BOOKING_RANGE");
    }
  });

  it("messages the player whose booking it cancels, once", async () => {
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
    const sent: { chat_id: string; text: string }[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true, result: {} });
    });
    const { place, admin, first } = await openClub();
    const player = await prisma.user.create({
      data: { name: "Nino", telegram_user_id: BigInt(777) },
    });
    signIn(player);
    const booking = await call(book, "", slot(first, 18));

    signIn(admin);
    const cancel = { booking_ids: [booking.body.id], reason: "No light" };
    await call(cancelStaff, place.id, cancel);
    const again = await call(cancelStaff, place.id, cancel);
    expect(again.body.cancelled_ids).toEqual([]);
    await flushAfter();
    expect(sent).toHaveLength(1);
    expect(sent[0].chat_id).toBe("777");
    expect(sent[0].text).toMatch(/Club, Table 1[\s\S]*18:00[\s\S]*No light/);
  });
});

describe("events", () => {
  // Wednesday evenings, 18:00-21:00; events are created about a week ahead.
  const weekly = (placeId: string) =>
    prisma.eventTemplate.create({
      data: {
        place_id: placeId,
        title: "Ladder",
        days_of_week: [3],
        local_time: new Date("1970-01-01T18:00:00Z"),
        duration_minutes: 180,
      },
    });
  const freeHours = async (placeId: string, day: number) => {
    const res = await call(slots, placeId, undefined, `?date=2027-01-${day}`);
    return res.body.slots
      .filter((s: { free_resource_ids: string[] }) => s.free_resource_ids[0])
      .map((s: { start_at: string }) => new Date(s.start_at).getUTCHours() + 4);
  };

  it("take every table while they last", async () => {
    const { place, first } = await openClub();
    await makeEvent({ place_id: place.id, start_at: new Date(at(18)) });
    expect(await freeHours(place.id, 11)).toEqual([
      13, 14, 15, 16, 17, 19, 20, 21,
    ]);
    expect((await call(book, "", slot(first, 18))).body.code).toBe(
      "SLOT_TAKEN",
    );
    const phone = {
      type: "STAFF",
      start_at: at(18),
      end_at: at(19),
      note: "Dato",
    };
    expect((await call(reserve, place.id, phone)).body.code).toBe(
      "EVENT_AT_THAT_TIME",
    );
    expect(
      (await call(reserve, place.id, { ...phone, type: "BLOCK" })).status,
    ).toBe(201);
  });

  it("count weekly events that are not created yet", async () => {
    const { place, first } = await openClub();
    await weekly(place.id);
    const free = [10, 11, 12, 13, 14, 15, 16, 17, 21];
    expect(await freeHours(place.id, 13)).toEqual(free);
    await materializeUpcoming();
    expect(await prisma.event.count()).toBe(1);
    expect(await freeHours(place.id, 13)).toEqual(free);
    // The week after has no event yet.
    expect(await freeHours(place.id, 20)).toEqual(free);
    expect((await call(book, "", slot(first, 19, 20))).body.code).toBe(
      "SLOT_TAKEN",
    );
  });

  it("free their time when moved or cancelled", async () => {
    const { place } = await openClub();
    await weekly(place.id);
    await materializeUpcoming();
    const event = await prisma.event.findFirstOrThrow();
    const moved = await call(editEvent, event.id, {
      start_at: "2027-01-13T10:00",
    });
    expect(moved.status).toBe(200);
    expect(await freeHours(place.id, 13)).toEqual([
      13, 14, 15, 16, 17, 18, 19, 20, 21,
    ]);
    await call(cancelEvent, event.id, { reason: "No light" });
    expect(await freeHours(place.id, 13)).toHaveLength(12);
  });

  it("can't be created or moved over people's bookings", async () => {
    const { place, first } = await openClub();
    await call(book, "", slot(first, 18));
    const created = await call(createEvent, "", {
      place_id: place.id,
      title: "Cup",
      description: null,
      start_at: at(18),
    });
    expect(created.body.code).toBe("EVENT_TIME_BOOKED");
    expect(await prisma.event.count()).toBe(0);

    const event = await makeEvent({
      place_id: place.id,
      start_at: new Date(at(16)),
    });
    const longer = await call(editEvent, event.id, { duration_minutes: 150 });
    expect(longer.body.code).toBe("EVENT_TIME_BOOKED");
    expect((await call(editEvent, event.id, { title: "Cup" })).status).toBe(
      200,
    );
    expect(
      (await call(editEvent, event.id, { duration_minutes: 120 })).status,
    ).toBe(200);
  });

  it("over an earlier booking keep it and can still be edited", async () => {
    const { place, first } = await openClub();
    await call(book, "", slot(first, 19, 13));
    await weekly(place.id);
    await materializeUpcoming();
    const event = await prisma.event.findFirstOrThrow();
    expect(
      (await call(editEvent, event.id, { duration_minutes: 150 })).status,
    ).toBe(200);
    expect((await call(mine, "")).body.bookings).toHaveLength(1);
  });

  it("never end up at the same time as a booking made just then", async () => {
    const { place, first } = await openClub();
    const results = await Promise.all([
      call(book, "", slot(first, 18)),
      call(createEvent, "", {
        place_id: place.id,
        title: "Cup",
        description: null,
        start_at: at(18),
      }),
    ]);
    expect(results.map((r) => r.status).filter((s) => s === 409)).toHaveLength(
      1,
    );
  });
});

describe("booking settings", () => {
  it("saves and returns them as entered", async () => {
    const { place } = await openClub();
    const hours = [
      {
        days_of_week: [5, 6],
        opens_at: "18:00",
        closes_at: "02:00",
        slot_minutes: 90,
      },
    ];
    await call(setSettings, place.id, { booking_hours: hours });
    expect((await call(settings, place.id)).body).toMatchObject({
      booking_enabled: true,
      booking_days_ahead: 14,
      booking_hours: hours,
      resources: [{ name: "Table 1" }, { name: "Table 2" }],
    });
  });

  it("refuses overlapping hours and keeps the old ones", async () => {
    const { place } = await openClub();
    const range = { opens_at: "10:00", closes_at: "14:00", slot_minutes: 60 };
    const res = await call(setSettings, place.id, {
      booking_hours: [
        { days_of_week: [1, 2], ...range },
        { days_of_week: [2], ...range, opens_at: "13:00" },
      ],
    });
    expect(res.body.code).toBe("BOOKING_HOURS_OVERLAP");
    expect(await prisma.bookingHours.count()).toBe(1);
  });

  it("refuses a second table with the same name", async () => {
    const { place, second } = await openClub();
    for (const res of [
      await call(addResources, place.id, { names: ["Table 1"] }),
      await call(setResource, second, { name: "Table 1" }),
    ]) {
      expect(res.body.code).toBe("RESOURCE_NAME_TAKEN");
    }
  });

  it("locks the timezone while bookings are ahead", async () => {
    const { place, first } = await openClub();
    await call(book, "", slot(first, 18));
    signIn({ id: "super", role: "SUPERADMIN" });
    const res = await call(setPlace, place.id, { timezone: "Europe/Berlin" });
    expect(res.body.code).toBe("TIMEZONE_LOCKED");
  });

  it("is closed to players and to another place's admin", async () => {
    const { place, first } = await openClub();
    const stranger = await makeUser();
    const otherPlace = await prisma.place.create({ data: { name: "Other" } });
    await makePlaceAdmin(stranger.id, otherPlace.id);
    const block = {
      type: "BLOCK",
      start_at: at(17),
      end_at: at(20),
      note: "x",
    };
    const booking = await call(book, "", slot(first, 18));

    for (const user of [stranger, await makeUser()]) {
      signIn(user);
      const attempts = [
        call(settings, place.id),
        call(setSettings, place.id, { booking_enabled: false }),
        call(addResources, place.id, { names: ["Mine"] }),
        call(setResource, first, { active: false }),
        call(dayView, place.id, undefined, `?from=${at(0)}&to=${at(24)}`),
        call(reserve, place.id, block),
        call(cancelStaff, place.id, { booking_ids: [booking.body.id] }),
      ];
      for (const res of await Promise.all(attempts)) {
        expect(res.status).toBe(403);
      }
    }

    // Through their own place they still can't reach this one.
    signIn(stranger);
    const taken = await call(reserve, otherPlace.id, {
      ...block,
      resource_ids: [first],
    });
    expect(taken.body.code).toBe("RESOURCE_NOT_FOUND");
    const lifted = await call(cancelStaff, otherPlace.id, {
      booking_ids: [booking.body.id],
    });
    expect(lifted.body.cancelled_ids).toEqual([]);
    expect(await prisma.booking.count({ where: { status: "ACTIVE" } })).toBe(1);
  });
});
