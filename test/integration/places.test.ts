import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  user: null as { id: string; role: string } | null,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => session }));

import { POST as createEvent } from "@/app/api/events/route";
import {
  DELETE as restore,
  POST as archive,
} from "@/app/api/places/[id]/archive/route";
import { POST as cancelEvent } from "@/app/api/events/[id]/cancel/route";
import { PATCH as changeEvent } from "@/app/api/events/[id]/route";
import { DELETE as deleteTemplate } from "@/app/api/templates/[id]/route";
import { DELETE, PATCH } from "@/app/api/places/[id]/route";
import { GET as list, POST } from "@/app/api/places/route";
import { isTelegramUserPlaceAdmin } from "@/lib/bot/admin";
import { bookSlot } from "@/lib/bookings";
import { UserRole } from "@/types/model";
import { prisma } from "../helpers/db";
import {
  makeEvent,
  makePlace,
  makePlaceAdmin,
  makeResource,
  makeUser,
} from "../helpers/factories";

const request = (method: string, body: object) =>
  new NextRequest("http://localhost/x", {
    method,
    body: JSON.stringify(body),
  });

async function create(body: object) {
  const res = await POST(request("POST", body));
  return { status: res.status, body: await res.json() };
}

async function edit(id: string, body: object) {
  const res = await PATCH(request("PATCH", body), {
    params: Promise.resolve({ id }),
  });
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  session.user = { id: "super", role: "SUPERADMIN" };
});

describe("creating a place", () => {
  it("saves the chosen timezone", async () => {
    const res = await create({ name: " Batumi ", timezone: "Asia/Tbilisi" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: "Batumi",
      timezone: "Asia/Tbilisi",
    });
  });

  it.each([
    ["no timezone", {}],
    ["an unknown timezone", { timezone: "Asia/Batumi" }],
    ["an address", { timezone: "Asia/Tbilisi", location: "Main street 1" }],
    ["a script link", { timezone: "Asia/Tbilisi", location: "javascript:a" }],
  ])("refuses %s", async (_, extra) => {
    expect((await create({ name: "Club", ...extra })).status).toBe(400);
    expect(await prisma.place.count()).toBe(0);
  });

  it("reports a taken name", async () => {
    await makePlace({ name: "Club" });
    const res = await create({ name: "Club", timezone: "Asia/Tbilisi" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("PLACE_NAME_TAKEN");
  });
});

describe("editing a place", () => {
  it("updates the map link", async () => {
    const place = await makePlace();
    const location = "https://maps.app.goo.gl/x";
    expect((await edit(place.id, { location })).body.location).toBe(location);
  });

  it("keeps the timezone while events are upcoming", async () => {
    const place = await makePlace();
    const event = await makeEvent({ place_id: place.id });
    const move = { timezone: "Asia/Tbilisi" };

    const refused = await edit(place.id, move);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("TIMEZONE_LOCKED");
    const renamed = { name: "Renamed", timezone: place.timezone };
    expect((await edit(place.id, renamed)).status).toBe(200);

    await prisma.event.update({
      where: { id: event.id },
      data: { status: "CANCELLED" },
    });
    expect((await edit(place.id, move)).body.timezone).toBe("Asia/Tbilisi");
  });
});

it("refuses anyone but a super-admin", async () => {
  const place = await makePlace({ name: "Club" });
  const admin = await makeUser();
  await makePlaceAdmin(admin.id, place.id);
  session.user = { id: admin.id, role: "USER" };

  expect((await edit(place.id, { name: "Mine" })).status).toBe(401);
  expect((await create({ name: "New", timezone: "Asia/Tbilisi" })).status).toBe(
    401,
  );
  expect(await prisma.place.findMany({ select: { name: true } })).toEqual([
    { name: "Club" },
  ]);
});

describe("archiving and deleting a place", () => {
  async function act(handler: typeof archive, id: string, body = {}) {
    const res = await handler(request("POST", body), {
      params: Promise.resolve({ id }),
    });
    return { status: res.status, code: (await res.json()).code };
  }
  const listed = async () =>
    (await (
      await list(new NextRequest("http://localhost/x"), {
        params: Promise.resolve({}),
      })
    ).json()) as { id: string }[];

  it("refuses while something is planned, then hides and restores", async () => {
    const place = await makePlace();
    const event = await makeEvent({ place_id: place.id });
    const template = await prisma.eventTemplate.create({
      data: {
        place_id: place.id,
        title: "Weekly",
        days_of_week: [1],
        local_time: new Date("1970-01-01T19:00Z"),
      },
    });
    const refused = { status: 409, code: "PLACE_IN_USE" };
    expect(await act(archive, place.id)).toEqual(refused);
    await prisma.event.update({
      where: { id: event.id },
      data: { status: "CANCELLED" },
    });
    expect(await act(archive, place.id)).toEqual(refused);
    await prisma.eventTemplate.update({
      where: { id: template.id },
      data: { enabled: false },
    });
    expect((await act(archive, place.id)).status).toBe(200);
    expect(await listed()).toEqual([]);

    expect((await act(restore, place.id)).status).toBe(200);
    expect(await listed()).toHaveLength(1);
    expect(await prisma.event.count()).toBe(1);
  });

  it("takes no new events and has no admins in Telegram", async () => {
    const place = await makePlace();
    const admin = await makeUser({ role: UserRole.SUPERADMIN });
    await prisma.user.update({
      where: { id: admin.id },
      data: { telegram_user_id: 7_400_000_001n },
    });
    session.user = { id: admin.id, role: "SUPERADMIN" };
    expect(await isTelegramUserPlaceAdmin(7_400_000_001, place.id)).toBe(true);
    await act(archive, place.id);
    expect(await isTelegramUserPlaceAdmin(7_400_000_001, place.id)).toBe(false);
    const res = await createEvent(
      request("POST", {
        place_id: place.id,
        title: "Late",
        description: null,
        start_at: "2030-01-01T10:00",
      }),
      { params: Promise.resolve({}) },
    );
    expect(res.status).toBe(409);
    expect(await prisma.event.count()).toBe(0);
  });

  it("keeps an archived place's events and templates as they are", async () => {
    const place = await makePlace();
    const event = await makeEvent({
      place_id: place.id,
      start_at: new Date("2020-01-01"),
    });
    const template = await prisma.eventTemplate.create({
      data: {
        place_id: place.id,
        title: "Weekly",
        days_of_week: [1],
        local_time: new Date("1970-01-01T19:00Z"),
        enabled: false,
      },
    });
    const admin = await makeUser();
    await makePlaceAdmin(admin.id, place.id);
    await act(archive, place.id);
    session.user = { id: admin.id, role: "USER" };
    const refused = { status: 409, code: "PLACE_ARCHIVED" };
    expect(await act(changeEvent, event.id, { title: "New" })).toEqual(refused);
    expect(await act(cancelEvent, event.id, { reason: "Closed" })).toEqual(
      refused,
    );
    expect(await act(deleteTemplate, template.id)).toEqual(refused);
  });

  it("refuses an event and a booking that arrive while it is archived", async () => {
    const place = await makePlace();
    const table = await makeResource({ place_id: place.id });
    const user = await makeUser({ role: UserRole.SUPERADMIN });
    session.user = { id: user.id, role: "SUPERADMIN" };
    await prisma.place.update({
      where: { id: place.id },
      data: { booking_enabled: true },
    });

    let late: Promise<unknown[]> | undefined;
    await prisma.$transaction(async (tx) => {
      await tx.place.update({
        where: { id: place.id },
        data: { archived_at: new Date() },
      });
      // Both start before the archiving commits.
      late = Promise.all([
        createEvent(
          request("POST", {
            place_id: place.id,
            title: "Late",
            description: null,
            start_at: "2030-01-01T10:00",
          }),
          { params: Promise.resolve({}) },
        ).then((res) => res.status),
        bookSlot(user.id, {
          resource_id: table.id,
          start_at: new Date("2030-01-01T10:00Z"),
        }).catch((err) => err.code),
      ]);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(await late).toEqual([409, "BOOKING_CLOSED"]);
    expect(await prisma.event.count()).toBe(0);
  });

  it("deletes a place with history only when its name is given", async () => {
    const empty = await makePlace();
    const used = await makePlace();
    await makeEvent({ place_id: used.id, start_at: new Date("2020-01-01") });
    expect((await act(DELETE, empty.id)).status).toBe(200);
    expect(await act(DELETE, used.id)).toEqual({
      status: 409,
      code: "PLACE_HAS_HISTORY",
    });
    expect((await act(DELETE, used.id, { confirm_name: "x" })).status).toBe(
      409,
    );
    expect(await prisma.place.count()).toBe(1);

    const table = await makeResource({ place_id: used.id });
    await prisma.booking.create({
      data: {
        resource_id: table.id,
        type: "BLOCK",
        start_at: new Date("2030-01-01T10:00Z"),
        end_at: new Date("2030-01-01T11:00Z"),
      },
    });
    const kept = await makeEvent();
    const named = { confirm_name: used.name };
    expect((await act(DELETE, used.id, named)).status).toBe(200);
    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.event.findMany({ select: { id: true } })).toEqual([
      { id: kept.id },
    ]);
  });

  it("is only for super-admins, not the place's own admin", async () => {
    const place = await makePlace();
    const admin = await makeUser();
    await makePlaceAdmin(admin.id, place.id);
    session.user = { id: admin.id, role: "USER" };
    for (const handler of [archive, restore, DELETE]) {
      expect((await act(handler, place.id)).status).toBe(401);
    }
  });
});
