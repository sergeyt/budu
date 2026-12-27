import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", () => ({
  requireUser: async () => ({ session: null, userId: "admin" }),
  isSuperAdmin: async () => true,
  isPlaceAdmin: async () => false,
}));

vi.mock("@/lib/locale", () => ({
  getTranslations: async () => (key: string) => key,
}));

import { PATCH } from "@/app/api/events/[id]/route";
import { cancelRegistration } from "@/lib/bot/registrations";
import { flushAfter } from "./helpers/after";
import { prisma } from "../helpers/db";
import { makeEvent, makeUser } from "../helpers/factories";

const patch = async (id: string, body: object) => {
  const res = await PATCH(
    new NextRequest("http://localhost/x", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
  expect(res.status).toBe(200);
  await flushAfter();
};

const TELEGRAM_BASE = 7_200_000_000;
let messaged: string[];

/** One confirmed player and three waiting, in order. */
async function busyEvent() {
  const event = await makeEvent({ capacity: 1, reserve_capacity: 5 });
  const users = [];
  for (let i = 0; i < 4; i++) {
    const user = await makeUser();
    await prisma.user.update({
      where: { id: user.id },
      data: { telegram_user_id: BigInt(TELEGRAM_BASE + i) },
    });
    await prisma.registration.create({
      data: {
        event_id: event.id,
        user_id: user.id,
        status: i === 0 ? "CONFIRMED" : "RESERVED",
        created_at: new Date(Date.now() - 60_000 + i * 1000),
      },
    });
    users.push(user);
  }
  return { event, users };
}

const order = async (eventId: string) =>
  (
    await prisma.registration.findMany({
      where: { event_id: eventId },
      orderBy: { created_at: "asc" },
    })
  ).map((r) => r.status[0]);

beforeEach(() => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "123:test");
  messaged = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    messaged.push(JSON.parse(String(init.body)).chat_id);
    return Response.json({ ok: true, result: {} });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("changing the number of places", () => {
  it("moves waiting players up in order and messages each once", async () => {
    const { event } = await busyEvent();
    await patch(event.id, { capacity: 3 });
    expect(await order(event.id)).toEqual(["C", "C", "C", "R"]);
    expect(messaged).toEqual([
      String(TELEGRAM_BASE + 1),
      String(TELEGRAM_BASE + 2),
    ]);

    await patch(event.id, { capacity: 3 });
    expect(messaged).toHaveLength(2);
  });

  it("moves everyone up when places become unlimited", async () => {
    const { event } = await busyEvent();
    await patch(event.id, { capacity: null });
    expect(await order(event.id)).toEqual(["C", "C", "C", "C"]);
  });

  it("never takes a place away when places are reduced", async () => {
    const { event } = await busyEvent();
    await patch(event.id, { capacity: 0 });
    expect(await order(event.id)).toEqual(["C", "R", "R", "R"]);
    expect(messaged).toEqual([]);
  });

  it("does nothing for an event that already started", async () => {
    const { event } = await busyEvent();
    await prisma.event.update({
      where: { id: event.id },
      data: { start_at: new Date(Date.now() - 1000) },
    });
    await patch(event.id, { capacity: 3 });
    expect(await order(event.id)).toEqual(["C", "R", "R", "R"]);
  });

  it("stays within the new limit when someone cancels at the same time", async () => {
    const { event, users } = await busyEvent();
    await Promise.all([
      patch(event.id, { capacity: 2 }),
      cancelRegistration(event.id, users[0].id),
    ]);
    expect(await order(event.id)).toEqual(["C", "C", "R"]);
  });
});
