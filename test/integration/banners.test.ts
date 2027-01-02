import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  user: null as { id: string; role: string } | null,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => session }));

import { GET as streamBanner } from "@/app/api/banners/[id]/route";
import { PATCH as changeEvent } from "@/app/api/events/[id]/route";
import { PATCH as changeTemplate } from "@/app/api/templates/[id]/route";
import { findNextEventForPlace } from "@/lib/bot/events";
import { materializeUpcoming } from "@/lib/bot/materialize";
import { importTemplatesMarkdown } from "@/lib/templateImport";
import { localTimeToDate } from "@/lib/templates";
import { prisma } from "../helpers/db";
import {
  makeEvent,
  makePlace,
  makePlaceAdmin,
  makeUser,
} from "../helpers/factories";

beforeEach(() => {
  session.user = null;
});

describe("event banners", () => {
  it("refuses a banner from another place", async () => {
    const admin = await makeUser();
    const place = await makePlace();
    const other = await makePlace();
    await makePlaceAdmin(admin.id, place.id);
    const event = await makeEvent({ place_id: place.id });
    const foreign = await prisma.placeBanner.create({
      data: {
        place_id: other.id,
        kind: "URL",
        value: "https://cdn.example/other.jpg",
      },
    });
    session.user = { id: admin.id, role: "USER" };
    const res = await changeEvent(
      new NextRequest("http://localhost/x", {
        method: "PATCH",
        body: JSON.stringify({ banner_id: foreign.id }),
      }),
      { params: Promise.resolve({ id: event.id }) },
    );
    expect(res.status).toBe(403);
    expect(
      (await prisma.event.findUnique({ where: { id: event.id } }))?.banner_id,
    ).toBeNull();
  });

  it("copies a template banner onto a new event", async () => {
    const place = await makePlace();
    const banner = await prisma.placeBanner.create({
      data: {
        place_id: place.id,
        kind: "URL",
        value: "https://cdn.example/week.jpg",
      },
    });
    await prisma.eventTemplate.create({
      data: {
        place_id: place.id,
        title: "Weekly",
        days_of_week: [1],
        local_time: localTimeToDate("19:00"),
        banner_id: banner.id,
      },
    });
    const now = new Date("2026-06-15T09:00:00.000Z");
    expect((await materializeUpcoming(now)).inserted).toBeGreaterThan(0);
    const events = await prisma.event.findMany({
      where: { place_id: place.id },
    });
    expect(events.every((event) => event.banner_id === banner.id)).toBe(true);
  });

  it("carries a template banner to upcoming events without their own", async () => {
    const admin = await makeUser();
    const place = await makePlace();
    await makePlaceAdmin(admin.id, place.id);
    const banner = (name: string) =>
      prisma.placeBanner.create({
        data: {
          place_id: place.id,
          kind: "URL",
          value: `https://cdn.example/${name}.jpg`,
        },
      });
    const [first, second, custom] = [
      await banner("first"),
      await banner("second"),
      await banner("custom"),
    ];
    const template = await prisma.eventTemplate.create({
      data: {
        place_id: place.id,
        title: "Weekly",
        days_of_week: [1],
        local_time: localTimeToDate("19:00"),
      },
    });
    const event = async (data: {
      banner_id?: string;
      status?: "CANCELLED";
      start_at?: Date;
    }) => {
      const { id } = await makeEvent({ place_id: place.id });
      await prisma.event.update({
        where: { id },
        data: { template_id: template.id, ...data },
      });
      return id;
    };
    const ids = [
      await event({ start_at: new Date(Date.now() + 86_400_000) }),
      await event({
        start_at: new Date(Date.now() + 2 * 86_400_000),
        banner_id: custom.id,
      }),
      await event({
        start_at: new Date(Date.now() + 3 * 86_400_000),
        status: "CANCELLED",
      }),
      await event({ start_at: new Date(Date.now() - 86_400_000) }),
    ];
    session.user = { id: admin.id, role: "USER" };
    const set = async (bannerId: string | null) => {
      const res = await changeTemplate(
        new NextRequest("http://localhost/x", {
          method: "PATCH",
          body: JSON.stringify({ banner_id: bannerId }),
        }),
        { params: Promise.resolve({ id: template.id }) },
      );
      expect(res.status).toBe(200);
      const rows = await prisma.event.findMany({
        where: { id: { in: ids } },
      });
      return ids.map((id) => rows.find((row) => row.id === id)?.banner_id);
    };
    expect(await set(first.id)).toEqual([first.id, custom.id, null, null]);
    expect(await set(second.id)).toEqual([second.id, custom.id, null, null]);
    expect(await set(null)).toEqual([null, custom.id, null, null]);

    const imported = await importTemplatesMarkdown(
      place.id,
      [
        "# Weekly",
        "```meta",
        `id: ${template.id}`,
        "when: Mon 19:00",
        "banner: https://cdn.example/first.jpg",
        "```",
      ].join("\n"),
      { prune: false },
    );
    expect(imported.ok).toBe(true);
    expect(
      (await prisma.event.findUnique({ where: { id: ids[0] } }))?.banner_id,
    ).toBe(first.id);
  });

  it("gives /announce_next the photo to post", async () => {
    const place = await makePlace();
    const banner = await prisma.placeBanner.create({
      data: { place_id: place.id, kind: "TELEGRAM", value: "file-next" },
    });
    const event = await makeEvent({ place_id: place.id });
    await prisma.event.update({
      where: { id: event.id },
      data: { banner_id: banner.id },
    });
    expect((await findNextEventForPlace(place.id))?.banner?.value).toBe(
      "file-next",
    );
  });

  it("streams a stored Telegram banner and ignores a raw file id", async () => {
    const token = "123:secret-token";
    vi.stubEnv("TELEGRAM_BOT_TOKEN", token);
    const place = await makePlace();
    const banner = await prisma.placeBanner.create({
      data: {
        place_id: place.id,
        kind: "TELEGRAM",
        value: "file-123",
        file_unique_id: "uniq-123",
      },
    });
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/getFile")) {
        expect(String(init?.body)).toContain("file-123");
        expect(String(init?.body)).not.toContain(token);
        return new Response(
          JSON.stringify({ ok: true, result: { file_path: "photos/a.jpg" } }),
          { headers: { "content-type": "application/json" } },
        );
      }
      return new Response(Uint8Array.from([1, 2, 3]), {
        headers: { "content-type": "image/jpeg" },
      });
    }) as typeof fetch;

    try {
      const res = await streamBanner(new NextRequest("http://localhost/x"), {
        params: Promise.resolve({ id: banner.id }),
      });
      expect(res.status).toBe(200);
      const bytes = new Uint8Array(await res.arrayBuffer());
      expect(Array.from(bytes)).toEqual([1, 2, 3]);
      expect(res.headers.get("content-type")).toBe("image/jpeg");
      const callsBefore = calls.length;
      const raw = await streamBanner(new NextRequest("http://localhost/x"), {
        params: Promise.resolve({ id: "file-123" }),
      });
      expect(raw.status).toBe(404);
      expect(calls.length).toBe(callsBefore);
    } finally {
      globalThis.fetch = realFetch;
      vi.unstubAllEnvs();
    }
  });
});
