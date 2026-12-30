/**
 * Announcement rendering and syncing, shared by the bot (posts and edits) and
 * the web app (edits after a web sign-up) so both produce the same message.
 */
import type { AnnouncementRef, EventRow, ParticipantRow } from "./types/bot";

const PARTICIPANT_LIST_LIMIT = 12;
// Telegram refuses longer messages. A photo caption is shorter than a text message.
const MESSAGE_LIMIT = 4096;
export const CAPTION_LIMIT = 1024;
const DESCRIPTION_LIMIT = 1000;
const MAX_EDITS_PER_SYNC = 5;
const MAX_RETRY_AFTER_SEC = 30;

function byStatus(participants: ParticipantRow[]) {
  return {
    confirmed: participants.filter((p) => p.status === "CONFIRMED"),
    reserved: participants.filter((p) => p.status === "RESERVED"),
  };
}

/** At most `limit` characters, "…" included, without splitting an emoji. */
function shownDescription(event: EventRow, limit = DESCRIPTION_LIMIT): string {
  const text = event.description?.trim() ?? "";
  if (text.length <= limit) {
    return text;
  }
  const cut = text.slice(0, Math.max(0, limit - 1));
  const kept = cut.replace(/[\uD800-\uDBFF]$/, "").trimEnd();
  return kept && `${kept}…`;
}

export function announcementSignature(
  event: EventRow,
  participants: ParticipantRow[],
): string {
  const { confirmed, reserved } = byStatus(participants);
  const ids = (rows: ParticipantRow[]) =>
    rows
      .slice(0, PARTICIPANT_LIST_LIMIT)
      .map((p) => p.user_id)
      .join(",");
  const description = shownDescription(event);
  return [
    event.status,
    event.title,
    event.start_at.toISOString(),
    event.capacity ?? "∞",
    event.reserve_capacity ?? "∞",
    `c${confirmed.length}:${ids(confirmed)}`,
    `r${reserved.length}:${ids(reserved)}`,
    ...(description ? [description] : []),
    ...(event.banner ? [`b${event.banner.id}`] : []),
  ].join("|");
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function formatEventWhen(
  startAt: Date,
  timeZone: string,
  locale = "ru",
): string {
  return startAt.toLocaleString(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
}

export function renderParticipantList(
  participants: ParticipantRow[],
  opts: { limit?: number } = {},
): string {
  const limit = opts.limit ?? PARTICIPANT_LIST_LIMIT;
  const { confirmed, reserved } = byStatus(participants);

  const lines: string[] = [];
  lines.push(`✅ <b>Идут (${confirmed.length})</b>`);
  if (confirmed.length === 0) {
    lines.push("  <i>пока никого</i>");
  } else {
    for (const p of confirmed.slice(0, limit)) {
      lines.push(`  • ${escapeHtml(p.display_name)}`);
    }
    if (confirmed.length > limit) {
      lines.push(`  … и ещё ${confirmed.length - limit}`);
    }
  }

  if (reserved.length > 0) {
    lines.push("");
    lines.push(`⏳ <b>Резерв (${reserved.length})</b>`);
    for (const p of reserved.slice(0, limit)) {
      lines.push(`  • ${escapeHtml(p.display_name)}`);
    }
    if (reserved.length > limit) {
      lines.push(`  … и ещё ${reserved.length - limit}`);
    }
  }

  return lines.join("\n");
}

function composeAnnouncement(
  event: EventRow,
  participants: ParticipantRow[],
  listLimit: number,
  messageLimit: number,
): string {
  const { confirmed, reserved } = byStatus(participants);

  const lines: string[] = [];
  if (event.status === "CANCELLED") {
    lines.push("❌ <b>Событие отменено</b>");
  }
  lines.push(
    `🏓 <b>${escapeHtml(event.title)}</b> — ${escapeHtml(event.place_name)}`,
  );
  lines.push(`🗓 ${formatEventWhen(event.start_at, event.place_timezone)}`);
  if (event.capacity != null) {
    lines.push(
      `👥 Мест: ${confirmed.length}/${event.capacity}${
        event.reserve_capacity
          ? ` · резерв ${reserved.length}/${event.reserve_capacity}`
          : ""
      }`,
    );
  }

  const list = renderParticipantList(participants, { limit: listLimit });
  // Long names leave less room for the text. Tags count here but not in
  // Telegram, so this errs on the safe side.
  const room = messageLimit - [...lines, "", "", "", list].join("\n").length;
  const description = shownDescription(
    event,
    Math.min(DESCRIPTION_LIMIT, Math.max(0, room)),
  );
  if (description) {
    lines.push("", escapeHtml(description));
  }

  lines.push("", list);
  return lines.join("\n");
}

export function renderAnnouncement(
  event: EventRow,
  participants: ParticipantRow[],
): string {
  const messageLimit = event.banner?.value ? CAPTION_LIMIT : MESSAGE_LIMIT;
  let listLimit = PARTICIPANT_LIST_LIMIT;
  let text = composeAnnouncement(event, participants, listLimit, messageLimit);
  while (text.length > messageLimit && listLimit > 0) {
    listLimit -= 1;
    text = composeAnnouncement(event, participants, listLimit, messageLimit);
  }
  if (text.length <= messageLimit) {
    return text;
  }
  return shownDescription({ ...event, description: text }, messageLimit);
}

export type ReplyMarkup = Record<string, unknown>;

export type AnnouncementBanner = {
  id: string;
  kind: "URL" | "TELEGRAM";
  value: string;
};

export type DesiredAnnouncement = {
  text: string;
  replyMarkup: ReplyMarkup | undefined;
  banner: AnnouncementBanner | null;
};

export type AppliedAnnouncement = {
  message_id: number;
  media: "text" | "photo";
  banner_key: string | null;
};

export type AnnouncementEditPlan = "text" | "caption" | "media" | "replace";

/** How to change the message already in the chat. */
export function announcementEditPlan(
  ref: AnnouncementRef,
  banner: { id: string } | null,
): AnnouncementEditPlan {
  const wantPhoto = banner !== null;
  const hasPhoto = (ref.media ?? "text") === "photo";
  if (!wantPhoto && !hasPhoto) {
    return "text";
  }
  if (wantPhoto && hasPhoto && banner) {
    return ref.banner_key === banner.id ? "caption" : "media";
  }
  return "replace";
}

/**
 * Apply a plan. A new message is sent before the old one is deleted, so a
 * failed send leaves the current post in place.
 */
export async function performAnnouncementUpdate(opts: {
  ref: AnnouncementRef;
  banner: AnnouncementBanner | null;
  editText: () => Promise<unknown>;
  editCaption: () => Promise<unknown>;
  editMedia: () => Promise<unknown>;
  send: () => Promise<{ message_id: number }>;
  deleteMessage: () => Promise<unknown>;
  onDeleteError?: (err: unknown) => void;
}): Promise<AppliedAnnouncement> {
  const plan = announcementEditPlan(opts.ref, opts.banner);
  const applied: AppliedAnnouncement = {
    message_id: opts.ref.message_id,
    media: opts.banner ? "photo" : "text",
    banner_key: opts.banner?.id ?? null,
  };
  if (plan === "text") {
    await opts.editText();
    return applied;
  }
  if (plan === "caption") {
    await opts.editCaption();
    return applied;
  }
  if (plan === "media") {
    await opts.editMedia();
    return applied;
  }
  const sent = await opts.send();
  try {
    await opts.deleteMessage();
  } catch (err) {
    opts.onDeleteError?.(err);
  }
  return { ...applied, message_id: sent.message_id };
}

export type SyncDeps = {
  listRefs: () => Promise<AnnouncementRef[]>;
  load: () => Promise<{
    event: EventRow;
    participants: ParticipantRow[];
  } | null>;
  /** Buttons for this message; null when unknown, which skips the edit. */
  keyboard: (ref: AnnouncementRef) => Promise<ReplyMarkup | null>;
  apply: (
    ref: AnnouncementRef,
    desired: DesiredAnnouncement,
  ) => Promise<AppliedAnnouncement>;
  save: (ref: AnnouncementRef) => Promise<unknown>;
  onError: (ref: AnnouncementRef, err: unknown) => void;
  sleep?: (ms: number) => Promise<unknown>;
};

/** Fields shared by grammY's GrammyError and the web app's TelegramApiError. */
type TelegramErrorLike = {
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
};

/**
 * Bring every posted message up to date. The bot and the web app may edit the
 * same message at once, so after each edit we re-read the event and edit again
 * if it moved on; otherwise a slow, older edit could be the one that sticks.
 */
export async function syncAnnouncements(deps: SyncDeps): Promise<void> {
  const refs = await deps.listRefs();
  await Promise.all(
    refs.map(async (ref) => {
      try {
        await syncOne(deps, ref);
      } catch (err) {
        deps.onError(ref, err);
      }
    }),
  );
}

async function syncOne(deps: SyncDeps, ref: AnnouncementRef): Promise<void> {
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let shown = ref.last_signature;

  for (let i = 0; i < MAX_EDITS_PER_SYNC; i++) {
    const state = await deps.load();
    if (!state) {
      return;
    }
    const next = announcementSignature(state.event, state.participants);
    if (next === shown) {
      return;
    }
    const cancelled = state.event.status === "CANCELLED";
    const replyMarkup = cancelled ? null : await deps.keyboard(ref);
    if (!cancelled && !replyMarkup) {
      return;
    }

    const banner = state.event.banner?.value
      ? {
          id: state.event.banner.id,
          kind: state.event.banner.kind,
          value: state.event.banner.value,
        }
      : null;
    let applied: AppliedAnnouncement = {
      message_id: ref.message_id,
      media: banner ? "photo" : "text",
      banner_key: banner?.id ?? null,
    };
    try {
      applied = await deps.apply(ref, {
        text: renderAnnouncement(state.event, state.participants),
        replyMarkup: replyMarkup ?? undefined,
        banner,
      });
    } catch (err) {
      const tg = err as TelegramErrorLike;
      const wait = tg.parameters?.retry_after;
      if (tg.error_code === 429 && wait && wait <= MAX_RETRY_AFTER_SEC) {
        await sleep(wait * 1000);
        continue;
      }
      if (!tg.description?.includes("message is not modified")) {
        throw err;
      }
    }

    shown = next;
    await deps.save({
      ...ref,
      message_id: applied.message_id,
      media: applied.media,
      banner_key: applied.banner_key,
      last_rendered_at: new Date().toISOString(),
      last_signature: next,
      ...(replyMarkup && { reply_markup: replyMarkup }),
    });
  }
}
