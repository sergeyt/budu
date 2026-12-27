import { describe, expect, it, vi } from "vitest";
import {
  announcementSignature,
  renderAnnouncement,
  syncAnnouncements,
} from "./announcement";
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
    edit: vi.fn(async (_ref: AnnouncementRef, text: string) => {
      edits.push(text);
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
    expect(deps.edit).toHaveBeenCalledTimes(1);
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
    expect(deps.edit).not.toHaveBeenCalled();
  });

  it("edits again when someone signs up during the edit", async () => {
    const { deps, state, edits } = harness([ref()], [person("ann")]);
    deps.edit.mockImplementationOnce(async (_ref, text) => {
      edits.push(text);
      state.participants = [person("ann"), person("bob")];
    });
    await syncAnnouncements(deps);
    expect(edits).toHaveLength(2);
    expect(edits[1]).toContain("bob");
  });

  it("waits and retries when Telegram rate-limits", async () => {
    const { deps } = harness([ref()], [person("a")]);
    deps.edit.mockRejectedValueOnce({
      error_code: 429,
      parameters: { retry_after: 3 },
    });
    await syncAnnouncements(deps);
    expect(deps.sleep).toHaveBeenCalledWith(3000);
    expect(deps.edit).toHaveBeenCalledTimes(2);
    expect(deps.onError).not.toHaveBeenCalled();
  });

  it("treats 'message is not modified' as done", async () => {
    const { deps } = harness([ref()], [person("a")]);
    deps.edit.mockRejectedValueOnce({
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
    deps.edit.mockImplementation(async (r) => {
      if (r.chat_id === "gone") {
        throw new Error("chat not found");
      }
    });
    await syncAnnouncements(deps);
    expect(deps.onError).toHaveBeenCalledTimes(1);
    expect(deps.save.mock.calls.map(([r]) => r.chat_id)).toEqual(["ok"]);
  });

  it("leaves the message alone when no keyboard is known", async () => {
    const { deps } = harness([ref()], [person("a")]);
    await syncAnnouncements({ ...deps, keyboard: async () => null });
    expect(deps.edit).not.toHaveBeenCalled();
  });

  it("removes the buttons of a cancelled event", async () => {
    const { deps, state } = harness([ref()], []);
    state.event = { ...event, status: "CANCELLED" };
    await syncAnnouncements({ ...deps, keyboard: async () => null });
    expect(deps.edit).toHaveBeenCalledWith(
      expect.anything(),
      expect.stringContaining("отменено"),
      undefined,
    );
  });
});
