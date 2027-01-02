import { assertEquals, assertStringIncludes } from "jsr:@std/assert@^1.0.0";

Deno.env.set("TELEGRAM_BOT_TOKEN", "123:test-token");
Deno.env.set("TELEGRAM_LINK_SECRET", "test-link-secret-0123456789");
Deno.env.set("BOT_INTERNAL_TOKEN", "test-internal-token-0123456789");
Deno.env.set("API_BASE_URL", "http://web.test");
const { createBot } = await import("@/bot.ts");

type Call = { method: string; path: string; body: Record<string, unknown> };

const TODAY = {
  date: "2099-01-06",
  timezone: "Europe/Moscow",
  has_tables: true,
  has_hours: true,
  events: [{
    title: "Cup",
    start_at: "2099-01-06T17:00:00.000Z",
    end_at: "2099-01-06T19:00:00.000Z",
  }],
  bookings: [
    ["PLAYER", "Table 1", "09", "10", "Nino <3", "with Gio"],
    ["BLOCK", "Table 1", "11", "12", null, "Repair"],
    ["BLOCK", "Table 2", "11", "12", null, "Repair"],
  ].map(([type, table, from, to, player, note], i) => ({
    id: `b${i}`,
    type,
    resource_id: String(table),
    resource_name: table,
    start_at: `2099-01-06T${from}:00:00.000Z`,
    end_at: `2099-01-06T${to}:00:00.000Z`,
    player_name: player,
    note,
  })),
};

const PLACE = { id: "p1", name: "Club" };
const BANNER_ID = "cm5bannerabcdefghijklmnop";
const EVENT = {
  id: "ev_1",
  title: "Ladder",
  start_at: "2027-01-06T16:00:00.000Z",
  capacity: 10,
  status: "SCHEDULED",
  place_id: "p1",
  place_name: "Club",
  place_timezone: "Europe/Moscow",
};

/** The real bot, with Telegram and the web app replaced by recorders. */
function setup() {
  const sent: Call[] = [];
  // Telegram is faked at the HTTP level: a conversation builds its own API
  // client, which keeps these options but not the transformers on `bot.api`.
  const telegram = (url: unknown, init?: { body?: unknown }) => {
    sent.push({
      method: String(url).split("/").pop() ?? "",
      path: "",
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    return Promise.resolve(
      Response.json({ ok: true, result: { message_id: 1 } }),
    );
  };
  const bot = createBot({ client: { fetch: telegram as typeof fetch } });
  bot.botInfo = {
    id: 1,
    is_bot: true,
    first_name: "b",
    username: "b_bot",
  } as typeof bot.botInfo;
  const requests: Call[] = [];
  let bookingEnabled = true;
  const banners = [{
    id: BANNER_ID,
    kind: "URL",
    url: "https://cdn.example/old.jpg",
    created_at: "2026-01-01T00:00:00.000Z",
  }];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const path = String(input).replace("http://web.test/api/internal/bot", "");
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    requests.push({ method: init?.method ?? "GET", path, body });
    if (path === "/places/p1/bookings") {
      bookingEnabled = body.booking_enabled;
    }
    const reply = path.startsWith("/places/p1/bookings")
      ? { ...TODAY, booking_enabled: bookingEnabled }
      : path.endsWith("/admin-places")
      ? [PLACE]
      : path.endsWith("/admin-invite")
      ? { token: "tok-en_1" }
      : path.startsWith("/places/p1/admin")
      ? { place: PLACE, is_super_admin: false, events: [EVENT], templates: [] }
      : path === "/admin-invites/accept"
      ? { place_name: "Club", already_admin: false }
      : path.endsWith("/participants")
      ? []
      : /^\/events\/ev_\w+$/.test(path)
      ? { ...EVENT, id: path.split("/")[2] }
      : path.startsWith("/places/p1/banners")
      ? banners
      : { id: "t1", title: "Daily", ok: true, place_id: "p1" };
    return Promise.resolve(Response.json(reply));
  };

  let id = 0;
  const from = { id: 7, is_bot: false, first_name: "A", language_code: "en" };
  const chat = { id: 7, type: "private" as const, first_name: "A" };
  const message = (text: string) => ({
    message_id: ++id,
    date: 0,
    chat,
    from,
    text,
    ...(text.startsWith("/") && {
      entities: [{
        type: "bot_command" as const,
        offset: 0,
        length: text.split(" ")[0].length,
      }],
    }),
  });
  return {
    sent,
    requests,
    say: (text: string) =>
      bot.handleUpdate({ update_id: ++id, message: message(text) }),
    send: (extra: Record<string, unknown>) =>
      bot.handleUpdate({
        update_id: ++id,
        message: {
          message_id: ++id,
          date: 0,
          chat,
          from,
          ...extra,
        },
      }),
    tap: (data: string) =>
      bot.handleUpdate({
        update_id: ++id,
        callback_query: {
          id: String(id),
          from,
          chat_instance: "c",
          data,
          message: message("menu"),
        },
      }),
    lastText: () => String(sent.findLast((c) => c.body.text)?.body.text),
    changes: () =>
      requests.filter((r) => r.method === "PATCH" || r.method === "DELETE"),
    restore: () => {
      globalThis.fetch = realFetch;
    },
  };
}

Deno.test("/new_template: weekdays are chosen with buttons", async () => {
  const t = setup();
  try {
    await t.say("/new_template");
    await t.say("1");
    await t.say("Daily");
    await t.tap("day:done"); // nothing chosen yet, so it keeps asking
    await t.tap("day:5");
    await t.tap("day:1");
    await t.tap("day:done");
    await t.say("19:00");
    await t.say("-");
    await t.say("Bring indoor shoes");
    const created = t.requests.find((r) => r.path === "/places/p1/templates");
    assertEquals(created?.body.description, "Bring indoor shoes");
    assertEquals(created?.body.days_of_week, [1, 5]);
    assertEquals(created?.body.local_time, "19:00");
  } finally {
    t.restore();
  }
});

Deno.test("/new_template: the announcement text can be skipped", async () => {
  const t = setup();
  try {
    await t.say("/new_template");
    await t.say("1");
    await t.say("Daily");
    await t.tap("day:1");
    await t.tap("day:done");
    await t.say("19:00");
    await t.say("-");
    await t.say("-");
    const created = t.requests.find((r) => r.path === "/places/p1/templates");
    assertEquals(created?.body.description, null);
  } finally {
    t.restore();
  }
});

Deno.test("/admin: menu leads to an event and changes its places", async () => {
  const t = setup();
  try {
    await t.say("/admin");
    await t.tap("adm:place:p1");
    await t.tap("adm:events:p1");
    await t.tap("adm:event:ev_1");
    assertStringIncludes(t.lastText(), "Registered: 0 of 10");
    await t.tap("adm:cap:ev_1");
    await t.say("lots");
    await t.say("12");
    assertEquals(t.changes(), [{
      method: "PATCH",
      path: "/events/ev_1/admin",
      body: { telegram_user_id: 7, capacity: 12 },
    }]);
  } finally {
    t.restore();
  }
});

Deno.test("/admin: today's bookings, and pausing booking", async () => {
  const t = setup();
  try {
    await t.say("/admin");
    await t.tap("adm:place:p1");
    await t.tap("adm:bookings:p1");
    assertStringIncludes(
      t.lastText(),
      [
        "12:00–13:00 · Nino &lt;3, with Gio · Table 1",
        "14:00–15:00 · ⛔ Repair · Table 1, Table 2",
        "20:00–22:00 · 🏆 Cup",
      ].join("\n"),
    );
    assertStringIncludes(t.lastText(), "booking is open");
    await t.tap("adm:pause:p1");
    assertStringIncludes(t.lastText(), "booking is paused");
    assertEquals(t.changes(), [{
      method: "PATCH",
      path: "/places/p1/bookings",
      body: { telegram_user_id: 7, booking_enabled: false },
    }]);
  } finally {
    t.restore();
  }
});

Deno.test("/admin: a very busy day still fits one message", async () => {
  const t = setup();
  const one = TODAY.bookings[0];
  TODAY.bookings = Array.from({ length: 200 }, (_, i) => ({
    ...one,
    player_name: `Player ${i}`,
  }));
  try {
    await t.tap("adm:bookings:p1");
    assertEquals(t.lastText().length < 4096, true);
    assertStringIncludes(t.lastText(), "more on the website");
  } finally {
    TODAY.bookings = [one];
    t.restore();
  }
});

Deno.test("/admin: a new question replaces the unanswered one", async () => {
  const t = setup();
  try {
    await t.tap("adm:cap:ev_1");
    await t.tap("adm:cancel:ev_1");
    await t.say("No hall today");
    assertEquals(t.changes(), [{
      method: "DELETE",
      path: "/events/ev_1/admin",
      body: { telegram_user_id: 7, reason: "No hall today" },
    }]);
  } finally {
    t.restore();
  }
});

Deno.test("/admin: a command instead of a reason keeps the event", async () => {
  const t = setup();
  try {
    await t.tap("adm:cancel:ev_1");
    await t.say("/cancel");
    await t.say("some text");
    assertEquals(t.changes(), []);
  } finally {
    t.restore();
  }
});

Deno.test("/admin: an invite link carries its token back to the server", async () => {
  const t = setup();
  try {
    await t.tap("adm:invite:p1");
    const payload = t.lastText().match(/t\.me\/b_bot\?start=(\S+)/)?.[1];
    assertEquals(payload, "adm_tok-en_1");
    await t.say(`/start ${payload}`);
    const accepted = t.requests.find((r) => r.path === "/admin-invites/accept");
    assertEquals(accepted?.body, {
      token: "tok-en_1",
      telegram_user_id: 7,
      first_name: "A",
    });
    assertStringIncludes(t.lastText(), "now an admin of “Club”");
  } finally {
    t.restore();
  }
});

Deno.test("/admin: a banner can be a link, a photo, or one used before", async () => {
  const t = setup();
  try {
    await t.tap("adm:bsend:ev_1");
    await t.say("https://cdn.example/a.jpg");
    await t.tap("adm:bset:ev_1:ghijklmnop");
    await t.tap("adm:bsend:ev_1");
    await t.send({
      photo: [{
        file_id: "ph_1",
        file_unique_id: "ph_1-u",
        width: 8,
        height: 8,
      }],
    });
    await t.tap("adm:tbset:t1:ban_1");
    assertEquals(t.changes(), [
      {
        method: "PATCH",
        path: "/events/ev_1/admin",
        body: {
          telegram_user_id: 7,
          banner: { url: "https://cdn.example/a.jpg" },
        },
      },
      {
        method: "PATCH",
        path: "/events/ev_1/admin",
        body: { telegram_user_id: 7, banner: { id: BANNER_ID } },
      },
      {
        method: "PATCH",
        path: "/events/ev_1/admin",
        body: {
          telegram_user_id: 7,
          banner: { file_id: "ph_1", file_unique_id: "ph_1-u" },
        },
      },
      {
        method: "PATCH",
        path: "/templates/t1",
        body: { telegram_user_id: 7, banner: { id: "ban_1" } },
      },
    ]);
  } finally {
    t.restore();
  }
});

Deno.test("/admin: a file that is not a photo is refused", async () => {
  const t = setup();
  try {
    await t.tap("adm:bsend:ev_1");
    await t.send({ document: { file_id: "doc", file_unique_id: "doc-u" } });
    assertEquals(t.changes(), []);
    assertStringIncludes(t.lastText(), "Send a photo, or an https link");
  } finally {
    t.restore();
  }
});

Deno.test("/new_template: replaces an unanswered admin question", async () => {
  const t = setup();
  try {
    await t.tap("adm:cap:ev_1");
    await t.say("/new_template");
    assertStringIncludes(t.lastText(), "Pick a place");
    await t.say("12");
    assertEquals(t.changes(), []);
  } finally {
    t.restore();
  }
});

Deno.test("/admin: banner buttons of a recurring event fit Telegram's limit", async () => {
  const t = setup();
  try {
    const eventId = `ev_${"a".repeat(32)}`;
    await t.tap(`adm:banner:${eventId}`);
    const markup = t.sent.findLast((c) => c.body.reply_markup)?.body
      .reply_markup as { inline_keyboard: { callback_data: string }[][] };
    const data = markup.inline_keyboard.flat().map((b) => b.callback_data);
    for (const value of data) {
      assertEquals(new TextEncoder().encode(value).length <= 64, true, value);
    }
    await t.tap(data[0]);
    assertEquals(t.changes(), [{
      method: "PATCH",
      path: `/events/${eventId}/admin`,
      body: { telegram_user_id: 7, banner: { id: BANNER_ID } },
    }]);
  } finally {
    t.restore();
  }
});

Deno.test("/admin: the event screen shows its banner", async () => {
  const t = setup();
  const url = "https://cdn.example/a.jpg";
  Object.assign(EVENT, { banner: { id: BANNER_ID, kind: "URL", value: url } });
  try {
    await t.tap("adm:event:ev_1");
    const photo = t.sent.find((c) => c.method === "sendPhoto");
    assertEquals(photo?.body.photo, url);
    assertStringIncludes(String(photo?.body.caption), "Registered: 0 of 10");
    assertEquals(t.sent.some((c) => c.method === "deleteMessage"), true);
  } finally {
    delete (EVENT as { banner?: unknown }).banner;
    t.restore();
  }
});

Deno.test("⋯ menu: only an admin of the place can change the banner", async () => {
  const t = setup();
  try {
    const buttons = () =>
      JSON.stringify(
        t.sent.findLast((c) => c.method === "sendMessage")?.body.reply_markup,
      );
    await t.say("/start more_ev_1");
    assertStringIncludes(buttons(), "adm:banner:ev_1");
    Object.assign(EVENT, { place_id: "other" });
    await t.say("/start more_ev_1");
    assertEquals(buttons().includes("adm:banner"), false);
  } finally {
    Object.assign(EVENT, { place_id: PLACE.id });
    t.restore();
  }
});

Deno.test("/admin: text too long for a caption is sent without the photo", async () => {
  const t = setup();
  const title = EVENT.title;
  Object.assign(EVENT, {
    title: "t".repeat(1100),
    banner: { id: BANNER_ID, kind: "URL", value: "https://cdn.example/a.jpg" },
  });
  try {
    await t.tap("adm:event:ev_1");
    assertEquals(t.sent.some((c) => c.method === "sendPhoto"), false);
    assertStringIncludes(t.lastText(), "Registered: 0 of 10");
  } finally {
    delete (EVENT as { banner?: unknown }).banner;
    Object.assign(EVENT, { title });
    t.restore();
  }
});
