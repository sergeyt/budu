import {
  assert,
  assertEquals,
  assertStringIncludes,
} from "jsr:@std/assert@^1.0.0";

Deno.env.set("TELEGRAM_BOT_TOKEN", "123:test-token");
Deno.env.set("TELEGRAM_LINK_SECRET", "test-link-secret-0123456789");
Deno.env.set("BOT_INTERNAL_TOKEN", "test-internal-token-0123456789");
Deno.env.set("API_BASE_URL", "http://web.test");
const { createBot } = await import("@/bot.ts");

type Json = Record<string, unknown>;
type Button = { text: string; callback_data: string };

// As long as real ids, to notice buttons over Telegram's 64 bytes.
const PLACE = "cplace0000000000000000000";
const T1 = "ctable1000000000000000000";
const T2 = "ctable2000000000000000000";
const BOOKING = "cbooking00000000000000000";
const DAY = "2099-01-06";
const START = "2099-01-06T15:00:00.000Z"; // 18:00 in Moscow
const END = "2099-01-06T16:00:00.000Z";

/** The real bot with a small fake of Telegram and the web app. */
function setup(chatType: "private" | "group" = "private") {
  const club = {
    places: [{
      id: PLACE,
      name: "Club",
      first_date: "2099-01-05",
      last_date: "2099-01-25",
    }],
    free: [T1, T2],
    booked: false,
    cancelUntil: START,
    refuse: null as Json | null,
  };
  const requests: { method: string; path: string; body: Json }[] = [];
  const sent: { method: string; body: Json }[] = [];
  let shown = "";

  const telegram = (url: unknown, init?: { body?: unknown }) => {
    const method = String(url).split("/").pop() ?? "";
    const body = JSON.parse(String(init?.body ?? "{}"));
    sent.push({ method, body });
    const content = JSON.stringify([body.text, body.reply_markup]);
    if (method === "editMessageText" && content === shown) {
      return Promise.resolve(Response.json({
        ok: false,
        error_code: 400,
        description: "Bad Request: message is not modified",
      }, { status: 400 }));
    }
    if (body.text && method !== "answerCallbackQuery") {
      shown = content;
    }
    return Promise.resolve(
      Response.json({ ok: true, result: { message_id: 1 } }),
    );
  };

  const booking = () => ({
    id: BOOKING,
    resource_id: T1,
    resource_name: "Table 1",
    place_id: PLACE,
    place_name: "Club",
    place_timezone: "Europe/Moscow",
    start_at: START,
    end_at: END,
    cancel_until: club.cancelUntil,
  });
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const path = String(input).replace("http://web.test/api/internal/bot", "");
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    requests.push({ method, path, body });
    if (method !== "GET" && path.startsWith("/bookings") && club.refuse) {
      return Promise.resolve(Response.json(club.refuse, { status: 409 }));
    }
    let reply: unknown = { id: "u1" };
    if (path === "/bookings/places") {
      reply = club.places;
    } else if (path.startsWith("/bookings/slots")) {
      reply = {
        place_id: PLACE,
        place_name: "Club",
        booking_enabled: true,
        timezone: "Europe/Moscow",
        last_date: "2099-01-25",
        resources: [{ id: T1, name: "Table 1" }, { id: T2, name: "Table 2" }],
        slots: [{
          start_at: START,
          end_at: END,
          free_resource_ids: club.free,
        }],
      };
    } else if (path === "/bookings") {
      club.booked = true;
      reply = booking();
    } else if (path.startsWith("/bookings?")) {
      reply = { bookings: club.booked ? [booking()] : [], events: [] };
    } else if (method === "DELETE") {
      club.booked = false;
      reply = { ok: true };
    }
    return Promise.resolve(Response.json(reply));
  };

  const bot = createBot({ client: { fetch: telegram as typeof fetch } });
  bot.botInfo = {
    id: 1,
    is_bot: true,
    first_name: "b",
    username: "b_bot",
  } as typeof bot.botInfo;

  let id = 0;
  const from = { id: 7, is_bot: false, first_name: "A", language_code: "en" };
  const message = (text: string) => ({
    message_id: ++id,
    date: 0,
    chat: chatType === "private"
      ? { id: 7, type: "private" as const, first_name: "A" }
      : { id: -7, type: "group" as const, title: "G" },
    from,
    text,
    entities: [{
      type: "bot_command" as const,
      offset: 0,
      length: text.length,
    }],
  });
  const screen = () => {
    const [text, markup] = JSON.parse(shown) as [
      string,
      { inline_keyboard: Button[][] } | undefined,
    ];
    return { text, buttons: markup?.inline_keyboard.flat() ?? [] };
  };
  const tapData = (data: string) =>
    bot.handleUpdate({
      update_id: ++id,
      callback_query: {
        id: String(id),
        from,
        chat_instance: "c",
        data,
        message: message("menu"),
      },
    });
  return {
    club,
    requests,
    screen,
    tapData,
    say: (text: string) =>
      bot.handleUpdate({ update_id: ++id, message: message(text) }),
    /** Tap a button on the current screen; returns what it carried. */
    tap: async (label: string) => {
      const { buttons } = screen();
      for (const b of buttons) {
        const size = new TextEncoder().encode(b.callback_data).length;
        assert(size <= 64, `${b.callback_data} is ${size} bytes`);
      }
      const button = buttons.find((b) => b.text.includes(label));
      assert(button, `no “${label}” in ${buttons.map((b) => b.text)}`);
      await tapData(button.callback_data);
      return button.callback_data;
    },
    alert: () =>
      sent.findLast((c) => c.method === "answerCallbackQuery")?.body.text,
    changes: () =>
      requests.filter((r) =>
        r.method !== "GET" && r.path.startsWith("/bookings")
      ),
    restore: () => {
      globalThis.fetch = realFetch;
    },
  };
}

type Test = ReturnType<typeof setup>;

function bookingTest(
  name: string,
  fn: (t: Test) => Promise<void>,
  chatType?: "group",
) {
  Deno.test(name, async () => {
    const t = setup(chatType);
    try {
      await fn(t);
    } finally {
      t.restore();
    }
  });
}

async function toConfirmation(t: Test, table: string) {
  await t.say("/book");
  await t.tap("6 Jan");
  await t.tap("18:00 (2)");
  await t.tap(table);
}

bookingTest("/book: day, time, any table, confirm; twice is one", async (t) => {
  await toConfirmation(t, "Any free");
  assertStringIncludes(t.screen().text, "18:00–19:00");
  assertStringIncludes(t.screen().text, "Table 1");
  assertEquals(t.changes(), []);

  const book = await t.tap("Book");
  assertStringIncludes(t.screen().text, "Booked");
  await t.tapData(book);
  assertEquals(t.alert(), undefined);
  const request = {
    method: "POST",
    path: "/bookings",
    body: { user_id: "u1", resource_id: T1, start_at: START },
  };
  assertEquals(t.changes(), [request, request]);

  await t.tap("My bookings");
  await t.tap("Table 1");
  assertStringIncludes(t.screen().text, "Cancel this?");
  await t.tap("Yes, cancel");
  assertEquals(t.changes().at(-1), {
    method: "DELETE",
    path: `/bookings/${BOOKING}`,
    body: { user_id: "u1" },
  });
  assertStringIncludes(t.screen().text, "no bookings");
});

bookingTest("/book: a chosen table is the one booked", async (t) => {
  await toConfirmation(t, "Table 2");
  await t.tap("Book");
  assertEquals(t.changes()[0].body.resource_id, T2);
});

bookingTest("/book: a table taken meanwhile shows fresh times", async (t) => {
  await toConfirmation(t, "Table 1");
  t.club.refuse = { error: "taken", code: "SLOT_TAKEN" };
  t.club.free = [T2];
  await t.tap("Book");
  assertStringIncludes(String(t.alert()), "just been taken");
  assert(t.screen().buttons.some((b) => b.text === "18:00 (1)"));
});

bookingTest("/book: an old button for a taken table says so", async (t) => {
  t.club.free = [T2];
  const time = (Date.parse(START) / 60_000).toString(36);
  await t.tapData(`bk:ask:${T1}:${DAY.replaceAll("-", "")}:${time}`);
  assertStringIncludes(String(t.alert()), "just been taken");
  assertStringIncludes(t.screen().text, "Choose a time");
  t.club.free = [];
  await t.tapData(`bk:slot:${PLACE}:${DAY.replaceAll("-", "")}:${time}`);
  assertStringIncludes(t.screen().text, "No free times");
  assertEquals(t.changes(), []);
});

bookingTest("/book: the limit is explained and nothing changes", async (t) => {
  await toConfirmation(t, "Table 1");
  t.club.refuse = {
    error: "limit",
    code: "BOOKING_LIMIT_REACHED",
    details: { limit: 3 },
  };
  await t.tap("Book");
  assertStringIncludes(String(t.alert()), "allowed here: 3");
  assertStringIncludes(t.screen().text, "Book it?");
});

bookingTest("/book: later days, and a choice of places", async (t) => {
  t.club.places.push({ ...t.club.places[0], id: "p2", name: "Other" });
  await t.say("/book");
  await t.tap("Club");
  await t.tap("Later days");
  assert(t.screen().buttons.some((b) => b.text.includes("25 Jan")));
  assert(!t.screen().buttons.some((b) => b.text.includes("26 Jan")));
  await t.tap("Earlier days");
  await t.tap("Back");
  assertStringIncludes(t.screen().text, "Where do you want to play?");

  t.club.places = [];
  await t.say("/book");
  assertStringIncludes(t.screen().text, "isn't open anywhere");
});

bookingTest("/my: too late to cancel has no button", async (t) => {
  t.club.booked = true;
  t.club.cancelUntil = "2020-01-01T00:00:00.000Z";
  await t.say("/my");
  assertStringIncludes(t.screen().text, "contact the club");
  assertStringIncludes(t.screen().text, "Table 1");
  assertEquals(t.screen().buttons.map((b) => b.text), ["Book a table"]);
});

bookingTest("/book: only in a private chat", async (t) => {
  await t.say("/book");
  assertStringIncludes(t.screen().text, "private chat");
  assertEquals(t.requests, []);
}, "group");

Deno.test("booking messages exist in both languages", async () => {
  const read = async (locale: string) =>
    Object.keys(
      JSON.parse(await Deno.readTextFile(`messages/${locale}.json`)).booking,
    );
  assertEquals(await read("en"), await read("ru"));
});
