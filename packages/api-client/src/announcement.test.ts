import { describe, expect, it, vi } from "vitest";
import {
  announcementEditPlan,
  announcementSignature,
  CAPTION_LIMIT,
  performAnnouncementUpdate,
  renderAnnouncement,
  syncAnnouncements,
} from "./announcement";
import type { DesiredAnnouncement } from "./announcement";
import type { AnnouncementRef, EventRow, ParticipantRow } from "./types/bot";

const event: EventRow = {
  id: "ev_1",
  title: "Friday <Open>",
  description: null,
  start_at: new Date("2027-01-08T15:00:00Z"),
  duration_minutes: 60,
  capacity: 2,
  reserve_capacity: 2,
  status: "SCHEDULED",
  place_id: "p1",
  place_name: "Batumi",
  place_timezone: "Asia/Tbilisi",
};

const person = (
  userId: string,
  status: ParticipantRow["status"] = "CONFIRMED",
): ParticipantRow => ({
  user_id: userId,
  status,
  display_name: userId,
  created_at: new Date(0),
});

const ref = (over: Partial<AnnouncementRef> = {}): AnnouncementRef => ({
  chat_id: "-100",
  message_id: 7,
  last_rendered_at: new Date().toISOString(),
  last_signature: "old",
  ...over,
});

function harness(refs: AnnouncementRef[], participants: ParticipantRow[]) {
  const state = { event, participants };
  const edits: string[] = [];
  const deps = {
    listRefs: async () => refs,
    load: vi.fn(async () => ({ ...state })),
    keyboard: async () => ({ inline_keyboard: [] }) as Record<string, unknown>,
    apply: vi.fn(async (ref: AnnouncementRef, desired: DesiredAnnouncement) => {
      edits.push(desired.text);
      return performAnnouncementUpdate({
        ref,
        banner: desired.banner,
        editText: async () => {},
        editCaption: async () => {},
        editMedia: async () => {
          edits.push(`media:${desired.banner?.id}`);
        },
        send: async (banner) => {
          edits.push(banner ? "send-photo" : "send-text");
          return { message_id: 99 };
        },
        deleteMessage: async () => {
          edits.push("delete");
        },
      });
    }),
    save: vi.fn(async (_ref: AnnouncementRef) => {}),
    onError: vi.fn(),
    sleep: vi.fn(async (_ms: number) => {}),
  };
  return { state, edits, deps };
}

describe("renderAnnouncement", () => {
  it("escapes names and shows venue time and counts", () => {
    const text = renderAnnouncement(event, [
      person("a"),
      person("b", "RESERVED"),
    ]);
    expect(text).toContain("Friday &lt;Open&gt;");
    expect(text).toContain("19:00");
    expect(text).toContain("1/2");
  });

  it("marks a cancelled event", () => {
    expect(renderAnnouncement({ ...event, status: "CANCELLED" }, [])).toContain(
      "отменено",
    );
  });
});

describe("description", () => {
  const withText = (description: string | null) => ({ ...event, description });

  it("is shown escaped, with its line breaks", () => {
    expect(
      renderAnnouncement(withText(" Bring <shoes>\nFee 10 "), []),
    ).toContain("\n\nBring &lt;shoes&gt;\nFee 10\n\n");
  });

  it("is cut so that Telegram accepts the message", () => {
    const text = renderAnnouncement(withText("я".repeat(5000)), []);
    expect(text).toContain("я…");
    expect(text.length).toBeLessThan(1300);
  });

  it("gives way to long names", () => {
    const people = Array.from({ length: 24 }, (_, i) => ({
      ...person(`u${i}`, i < 12 ? "CONFIRMED" : "RESERVED"),
      display_name: "n".repeat(140),
    }));
    const text = renderAnnouncement(withText("я".repeat(5000)), people);
    expect(text).toContain("я…");
    expect(text.length).toBeLessThanOrEqual(4096);
  });

  it("does not split an emoji", () => {
    const text = renderAnnouncement(withText(`${"x".repeat(998)}🏓🏓`), []);
    expect(text).toContain("x…");
  });

  it("changes the signature only when there is something to show", () => {
    const none = announcementSignature(event, []);
    expect(announcementSignature(withText("  "), [])).toBe(none);
    expect(announcementSignature(withText("Bring shoes"), [])).not.toBe(none);
  });
});

describe("announcementSignature", () => {
  it("notices a waitlist swap behind a long confirmed list", () => {
    const confirmed = Array.from({ length: 15 }, (_, i) => person(`c${i}`));
    expect(
      announcementSignature(event, [...confirmed, person("x", "RESERVED")]),
    ).not.toBe(
      announcementSignature(event, [...confirmed, person("y", "RESERVED")]),
    );
  });
});

describe("syncAnnouncements", () => {
  it("edits a message even if it was edited moments ago", async () => {
    const { deps } = harness([ref()], [person("a")]);
    await syncAnnouncements(deps);
    expect(deps.apply).toHaveBeenCalledTimes(1);
    expect(deps.save.mock.calls[0][0]).toMatchObject({
      message_id: 7,
      last_signature: announcementSignature(event, [person("a")]),
    });
  });

  it("skips a message that is already up to date", async () => {
    const people = [person("a")];
    const current = ref({
      last_signature: announcementSignature(event, people),
    });
    const { deps } = harness([current], people);
    await syncAnnouncements(deps);
    expect(deps.apply).not.toHaveBeenCalled();
  });

  it("edits again when someone signs up during the edit", async () => {
    const { deps, state, edits } = harness([ref()], [person("ann")]);
    deps.apply.mockImplementationOnce(async (r, desired) => {
      edits.push(desired.text);
      state.participants = [person("ann"), person("bob")];
      return {
        message_id: r.message_id,
        media: "text" as const,
        banner_key: null,
      };
    });
    await syncAnnouncements(deps);
    expect(edits).toHaveLength(2);
    expect(edits[1]).toContain("bob");
  });

  it("waits and retries when Telegram rate-limits", async () => {
    const { deps } = harness([ref()], [person("a")]);
    deps.apply.mockRejectedValueOnce({
      error_code: 429,
      parameters: { retry_after: 3 },
    });
    await syncAnnouncements(deps);
    expect(deps.sleep).toHaveBeenCalledWith(3000);
    expect(deps.apply).toHaveBeenCalledTimes(2);
    expect(deps.onError).not.toHaveBeenCalled();
  });

  it("treats 'message is not modified' as done", async () => {
    const { deps } = harness([ref()], [person("a")]);
    deps.apply.mockRejectedValueOnce({
      error_code: 400,
      description: "Bad Request: message is not modified: ...",
    });
    await syncAnnouncements(deps);
    expect(deps.save).toHaveBeenCalledTimes(1);
    expect(deps.onError).not.toHaveBeenCalled();
  });

  it("keeps updating other chats when one fails", async () => {
    const { deps } = harness(
      [ref({ chat_id: "gone" }), ref({ chat_id: "ok" })],
      [person("a")],
    );
    deps.apply.mockImplementation(async (r) => {
      if (r.chat_id === "gone") {
        throw new Error("chat not found");
      }
      return {
        message_id: r.message_id,
        media: "text" as const,
        banner_key: null,
      };
    });
    await syncAnnouncements(deps);
    expect(deps.onError).toHaveBeenCalledTimes(1);
    expect(deps.save.mock.calls.map(([r]) => r.chat_id)).toEqual(["ok"]);
  });

  it("leaves the message alone when no keyboard is known", async () => {
    const { deps } = harness([ref()], [person("a")]);
    await syncAnnouncements({ ...deps, keyboard: async () => null });
    expect(deps.apply).not.toHaveBeenCalled();
  });

  it("removes the buttons of a cancelled event", async () => {
    const { deps, state } = harness([ref()], []);
    state.event = { ...event, status: "CANCELLED" };
    await syncAnnouncements({ ...deps, keyboard: async () => null });
    expect(deps.apply).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        text: expect.stringContaining("отменено"),
        replyMarkup: undefined,
      }),
    );
  });
});

describe("banner on the announcement", () => {
  const banner = {
    id: "ban_1",
    kind: "URL" as const,
    url: "https://cdn.example/a.jpg",
    value: "https://cdn.example/a.jpg",
  };

  it("changes the signature when the banner changes", () => {
    expect(announcementSignature({ ...event, banner }, [])).not.toBe(
      announcementSignature(event, []),
    );
  });

  it("keeps a photo caption within Telegram's limit", () => {
    const text = renderAnnouncement(
      { ...event, banner, description: "я".repeat(5000) },
      Array.from({ length: 12 }, (_, i) => ({
        ...person(`u${i}`),
        display_name: "n".repeat(80),
      })),
    );
    expect(text.length).toBeLessThanOrEqual(CAPTION_LIMIT);
  });

  it("swaps the photo when the banner changes and replaces a text message", async () => {
    expect(
      announcementEditPlan(
        ref({ media: "photo", banner_key: "ban_1" }),
        banner,
      ),
    ).toBe("caption");
    expect(
      announcementEditPlan(ref({ media: "photo", banner_key: "old" }), banner),
    ).toBe("media");
    expect(announcementEditPlan(ref(), banner)).toBe("replace");
    expect(announcementEditPlan(ref({ media: "photo" }), null)).toBe("replace");

    const ops: string[] = [];
    const replaced = await performAnnouncementUpdate({
      ref: ref(),
      banner,
      editText: async () => ops.push("text"),
      editCaption: async () => ops.push("caption"),
      editMedia: async () => ops.push("media"),
      send: async () => {
        ops.push("send");
        return { message_id: 42 };
      },
      deleteMessage: async () => {
        ops.push("delete");
      },
    });
    expect(ops).toEqual(["send", "delete"]);
    expect(replaced).toMatchObject({
      message_id: 42,
      media: "photo",
      banner_key: "ban_1",
    });
  });
});

describe("banner edge cases", () => {
  const banner = {
    id: "ban_1",
    kind: "URL" as const,
    url: "https://cdn.example/a.jpg",
    value: "https://cdn.example/a.jpg",
  };
  const rejected = {
    error_code: 400,
    description: "Bad Request: failed to get HTTP URL content",
  };

  const update = (
    over: Partial<AnnouncementRef>,
    errors: { send?: unknown; media?: unknown; text?: unknown },
  ) => {
    const ops: string[] = [];
    const run = (name: string, err?: unknown) => async () => {
      ops.push(name);
      if (err) {
        throw err;
      }
    };
    const result = performAnnouncementUpdate({
      ref: ref(over),
      banner,
      editText: run("text", errors.text),
      editCaption: run("caption"),
      editMedia: run("media", errors.media),
      send: async (sent) => {
        await run(
          sent ? "send-photo" : "send-text",
          sent ? errors.send : undefined,
        )();
        return { message_id: 42 };
      },
      deleteMessage: run("delete"),
    });
    return { ops, result };
  };

  it("keeps a text post when Telegram rejects the banner", async () => {
    const { ops, result } = update(
      {},
      {
        send: rejected,
        text: { description: "Bad Request: message is not modified" },
      },
    );
    await expect(result).resolves.toEqual({
      message_id: 7,
      media: "text",
      banner_key: "ban_1",
    });
    expect(ops).toEqual(["send-photo", "text"]);
  });

  it("does not retry a rejected banner on the next edit", () => {
    expect(
      announcementEditPlan(ref({ media: "text", banner_key: "ban_1" }), banner),
    ).toBe("text");
  });

  it("replaces a photo with text when the new photo is rejected", async () => {
    const { ops, result } = update(
      { media: "photo", banner_key: "old" },
      { media: rejected },
    );
    await expect(result).resolves.toMatchObject({
      message_id: 42,
      media: "text",
    });
    expect(ops).toEqual(["media", "send-text", "delete"]);
  });

  it("does not fall back on unrelated errors", async () => {
    const { ops, result } = update(
      {},
      { send: { error_code: 403, description: "Forbidden: bot was kicked" } },
    );
    await expect(result).rejects.toMatchObject({ error_code: 403 });
    expect(ops).toEqual(["send-photo"]);
  });

  it("edits the replacement message if the event moves on", async () => {
    const { deps, state } = harness([ref()], []);
    state.event = { ...event, banner };
    const apply = deps.apply.getMockImplementation() as NonNullable<
      ReturnType<typeof deps.apply.getMockImplementation>
    >;
    deps.apply.mockImplementation(async (r, desired) => {
      const applied = await apply(r, desired);
      state.event = { ...state.event, title: "Moved" };
      return applied;
    });
    await syncAnnouncements(deps);
    expect(deps.apply.mock.calls.map(([r]) => r.message_id)).toEqual([7, 99]);
  });

  it("never cuts an overlong caption inside a tag or entity", () => {
    for (let pad = 0; pad < 6; pad++) {
      const text = renderAnnouncement(
        { ...event, banner, title: "x".repeat(pad) + "&".repeat(1100) },
        [],
      );
      expect(text.replace(/&(amp|lt|gt);/g, "")).not.toMatch(/[&<>]/);
    }
  });

  it("renders the full text beside the caption for the fallback", async () => {
    const { deps, state } = harness([ref()], []);
    const description = "d".repeat(1000);
    state.event = {
      ...event,
      banner,
      description,
      title: "t".repeat(100),
    };
    await syncAnnouncements(deps);
    const [, desired] = deps.apply.mock.calls[0];
    expect(desired.caption.length).toBeLessThanOrEqual(CAPTION_LIMIT);
    expect(desired.caption).not.toContain(description);
    expect(desired.text).toContain(description);
  });
});
