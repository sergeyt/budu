import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  user: null as { id: string; role: string } | null,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => session }));

import { PATCH } from "@/app/api/places/[id]/route";
import { POST } from "@/app/api/places/route";
import { prisma } from "../helpers/db";
import {
  makeEvent,
  makePlace,
  makePlaceAdmin,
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
