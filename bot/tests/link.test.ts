import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "jsr:@std/assert@^1.0.0";

Deno.env.set("TELEGRAM_BOT_TOKEN", "123:test-token");
Deno.env.set("TELEGRAM_LINK_SECRET", "test-link-secret-0123456789");
Deno.env.set("BOT_INTERNAL_TOKEN", "test-internal-token-0123456789");
Deno.env.set("API_BASE_URL", "http://web.test");
const { createBot } = await import("@/bot.ts");
const { createLinkCode } = await import("@/services/linkCode.ts");

type Call = { method: string; path: string; body: Record<string, unknown> };

const places = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Club ${i + 1}`,
  }));

type Chat = {
  id: number;
  type: "private" | "supergroup";
  title?: string;
  username?: string;
};

const GROUP: Chat = { id: -100, type: "supergroup", title: "Family" };

/** The real bot, with Telegram and the web app replaced by recorders. */
function setup(
  managed = places(1),
  chat: Chat = GROUP,
  { denied = false, editFails = false, denyOnly = "", answerFails = 0 } = {},
) {
  const sent: Call[] = [];
  const telegram = (url: unknown, init?: { body?: unknown }) => {
    sent.push({
      method: String(url).split("/").pop() ?? "",
      path: "",
      body: JSON.parse(String(init?.body ?? "{}")),
    });
    const refused = (editFails && String(url).endsWith("/editMessageText")) ||
      (String(url).endsWith("/answerCallbackQuery") && answerFails-- > 0);
    return Promise.resolve(
      Response.json(
        refused
          ? { ok: false, error_code: 400, description: "Bad Request" }
          : { ok: true, result: { message_id: 1 } },
      ),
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
  const realFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const path = String(input).replace("http://web.test/api/internal/bot", "");
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    requests.push({ method: init?.method ?? "GET", path, body });
    if (
      path.endsWith("/telegram") && (denied || path.includes(`/${denyOnly}/`))
    ) {
      return Promise.resolve(
        Response.json({ code: "FORBIDDEN", message: "no" }, { status: 403 }),
      );
    }
    const reply = path.endsWith("/admin-places")
      ? managed
      : path.endsWith("/telegram")
      ? { ok: true }
      : places(9).find((p) => path === `/places/${p.id}`);
    return Promise.resolve(Response.json(reply));
  };

  let id = 0;
  const from = { id: 7, is_bot: false, first_name: "A", language_code: "en" };
  const message = (text: string, extra = {}) => ({
    message_id: ++id,
    date: 0,
    chat: chat as never,
    from,
    text,
    ...(text.startsWith("/") && {
      entities: [{
        type: "bot_command" as const,
        offset: 0,
        length: text.split(" ")[0].length,
      }],
    }),
    ...extra,
  });
  return {
    requests,
    say: (text: string, extra = {}) =>
      bot.handleUpdate({ update_id: ++id, message: message(text, extra) }),
    tap: (data: string, menuId?: number) =>
      bot.handleUpdate({
        update_id: ++id,
        callback_query: {
          id: String(id),
          from,
          chat_instance: "c",
          data,
          message: {
            ...message("menu"),
            ...(menuId && { message_id: menuId }),
          },
        },
      }),
    last: () => sent.findLast((c) => c.body.text)!.body,
    buttons: () => {
      const markup = sent.findLast((c) => c.body.text)?.body.reply_markup as
        | { inline_keyboard: { callback_data: string }[][] }
        | undefined;
      return (markup?.inline_keyboard ?? []).flat().map((b) => b.callback_data);
    },
    answers: () => sent.filter((c) => c.method === "answerCallbackQuery"),
    edits: () => sent.filter((c) => c.method === "editMessageText"),
    clears: () => sent.filter((c) => c.method === "editMessageReplyMarkup"),
    replies: () => sent.filter((c) => c.method === "sendMessage"),
    links: () => requests.filter((r) => r.path.endsWith("/telegram")),
    restore: () => {
      globalThis.fetch = realFetch;
    },
  };
}

async function run(
  t: ReturnType<typeof setup>,
  test: () => Promise<void>,
): Promise<void> {
  try {
    await test();
  } finally {
    t.restore();
  }
}

Deno.test("/link in a group links the only place at once", async () => {
  const t = setup(places(1), { ...GROUP, username: "family_tt" });
  await run(t, async () => {
    await t.say("/link");
    assertEquals(t.links()[0].path, "/places/p1/telegram");
    assertEquals(t.links()[0].body, {
      chat_id: -100,
      label: "Family",
      username: "family_tt",
      telegram_user_id: 7,
    });
  });
});

Deno.test("/link with several places asks, and the tap links", async () => {
  const t = setup(places(2));
  await run(t, async () => {
    await t.say("/link");
    assertEquals(t.buttons(), ["lnk:p1", "lnk:p2"]);
    assertEquals(t.links(), []);
    await t.tap("lnk:p2");
    assertEquals(t.links()[0].path, "/places/p2/telegram");
    assertStringIncludes(String(t.last().text), "Club 2");
  });
});

Deno.test("a tap is answered even if the menu can't be edited", async () => {
  const t = setup(places(2), GROUP, { editFails: true });
  await run(t, async () => {
    await t.say("/link");
    await t.tap("lnk:p1");
    assertEquals(t.links().length, 1);
    assertEquals(t.answers().length, 1);
    assertEquals(t.clears()[0].body.reply_markup, { inline_keyboard: [] });
    assertStringIncludes(String(t.replies().at(-1)?.body.text), "Club 1");
  });
});

Deno.test("one menu links one place, however fast it is tapped", async () => {
  const t = setup(places(2));
  await run(t, async () => {
    const menu = 500;
    await Promise.all([t.tap("lnk:p1", menu), t.tap("lnk:p2", menu)]);
    await t.tap("lnk:p2", menu);
    assertEquals(t.links().map((r) => r.path), ["/places/p1/telegram"]);
    assertEquals(t.answers().length, 3);
  });
});

Deno.test("a refused tap leaves the menu for an admin", async () => {
  const t = setup(places(2), GROUP, { denied: true });
  await run(t, async () => {
    await t.tap("lnk:p1", 500);
    await t.tap("lnk:p1", 500);
    assertEquals(t.links().length, 2);
  });
});

Deno.test("a tap waits for a refused one on the same menu", async () => {
  const t = setup(places(2), GROUP, { denyOnly: "p1" });
  await run(t, async () => {
    await Promise.all([t.tap("lnk:p1", 500), t.tap("lnk:p2", 500)]);
    assertEquals(t.links().map((r) => r.path), [
      "/places/p1/telegram",
      "/places/p2/telegram",
    ]);
  });
});

Deno.test("a refusal that can't be shown leaves the menu usable", async () => {
  const t = setup(places(2), GROUP, { denyOnly: "p1", answerFails: 1 });
  await run(t, async () => {
    await assertRejects(() => t.tap("lnk:p1", 500));
    await t.tap("lnk:p2", 500);
    assertEquals(t.links().length, 2);
  });
});

Deno.test("a linked menu stays used when answering the tap fails", async () => {
  const t = setup(places(2), GROUP, { answerFails: 1 });
  await run(t, async () => {
    await assertRejects(() => t.tap("lnk:p1", 500));
    await t.tap("lnk:p2", 500);
    assertEquals(t.links().length, 1);
  });
});

Deno.test("/link shows five places and how to search for more", async () => {
  const t = setup(places(7));
  await run(t, async () => {
    await t.say("/link");
    assertEquals(t.buttons().length, 5);
    assertStringIncludes(String(t.last().text), "/link &lt;part of name&gt;");
  });
});

Deno.test("/link searches by part of the name", async () => {
  const t = setup(places(7));
  await run(t, async () => {
    await t.say("/link club 6");
    assertEquals(t.buttons(), ["lnk:p6"]);
    assertEquals(t.links(), []);
    await t.say("/link arena");
    assertStringIncludes(String(t.last().text), "No place of yours");
  });
});

Deno.test("/link tells others that only admins can link", async () => {
  const t = setup([]);
  await run(t, async () => {
    await t.say("/link");
    assertStringIncludes(String(t.last().text), "Only an admin");
    assertEquals(t.links(), []);
  });
});

Deno.test("a tap by someone the server refuses links nothing", async () => {
  const t = setup(places(2), GROUP, { denied: true });
  await run(t, async () => {
    await t.tap("lnk:p1");
    assertEquals(t.links().length, 1);
    assertStringIncludes(String(t.last().text), "Only an admin");
    assertEquals(t.edits(), []);
  });
});

Deno.test("/link without a code explains itself outside groups", async () => {
  const dm = setup(places(1), { id: 7, type: "private" });
  await run(dm, async () => {
    await dm.say("/link");
    assertStringIncludes(String(dm.last().text), "To link a group");
    assertEquals(dm.requests, []);
  });
  const anonymous = setup();
  await run(anonymous, async () => {
    await anonymous.say("/link", { sender_chat: GROUP });
    assertStringIncludes(String(anonymous.last().text), "To link a group");
    assertEquals(anonymous.requests, []);
  });
});

Deno.test("/link <code> links without an admin check", async () => {
  const code = await createLinkCode("p1");
  const t = setup([]);
  await run(t, async () => {
    await t.say(`/link ${code}`);
    assertEquals(t.links()[0].body, { chat_id: -100, label: "Family" });
  });
});
