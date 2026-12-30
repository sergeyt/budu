/**
 * Free-form Markdown codec for place event templates.
 *
 * Format (one H1 section per template):
 *
 *   # Title
 *
 *   Optional description…
 *
 *   ```meta
 *   id: clxyz…          # present on export; stable update key
 *   when: Wed 19:00     # required: weekdays (EN/RU or ISO 1–7), e.g.
 *                       # `Mon, Wed 19:00` or `Daily 19:00`
 *   duration: 60
 *   capacity: 24
 *   reserve: 6
 *   announce: 24h
 *   url: https://…
 *   banner: https://…   # direct image URL; omit to leave a Telegram banner
 *   enabled: false
 *   ```
 */

import { formatDuration, parseDuration } from "@/lib/duration";
import { weekdayName } from "@/lib/templates";

export type TemplateMarkdownFields = {
  id?: string;
  title: string;
  description: string | null;
  info_url: string | null;
  /**
   * `undefined` when the document has no banner line (leave the current one).
   * `null` clears it. A string is an https image URL.
   */
  banner_url?: string | null;
  days_of_week: number[];
  local_time: string;
  duration_minutes: number | null;
  capacity: number | null;
  reserve_capacity: number | null;
  announce_offset_minutes: number;
  enabled: boolean;
};

export type TemplateMarkdownParseError = {
  message: string;
  /** 1-based line in the source document, when known. */
  line?: number;
  /** Template title, when the error is inside a section. */
  title?: string;
};

export type TemplateMarkdownParseResult =
  | { ok: true; templates: TemplateMarkdownFields[] }
  | { ok: false; errors: TemplateMarkdownParseError[] };

const WEEKDAY_ALIASES: Record<string, number> = {
  mon: 1,
  monday: 1,
  пн: 1,
  понедельник: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  вт: 2,
  вторник: 2,
  wed: 3,
  wednesday: 3,
  ср: 3,
  среда: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  чт: 4,
  четверг: 4,
  fri: 5,
  friday: 5,
  пт: 5,
  пятница: 5,
  sat: 6,
  saturday: 6,
  сб: 6,
  суббота: 6,
  sun: 7,
  sunday: 7,
  вс: 7,
  воскресенье: 7,
};

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const EVERY_DAY_ALIASES = ["daily", "every day", "ежедневно", "каждый день"];

const META_FENCE = /^```meta\s*$/i;
const META_CLOSE = /^```\s*$/;
const H1 = /^#\s+(.+?)\s*$/;
// Description lines that would read as a heading or settings block get a
// leading backslash in the document.
const NEEDS_ESCAPE = /^(?=\\*(?:#\s|```meta\s*$))/gim;
const ESCAPED = /^\\(?=\\*(?:#\s|```meta\s*$))/gim;

const DEFAULT_ANNOUNCE = 1440;

/** Serialize templates to the editable Markdown document. */
export function serializeTemplatesMarkdown(
  templates: Array<{
    id?: string;
    title: string;
    description?: string | null;
    info_url?: string | null;
    banner_url?: string | null;
    days_of_week: number[];
    local_time: string | Date;
    duration_minutes?: number | null;
    capacity?: number | null;
    reserve_capacity?: number | null;
    announce_offset_minutes?: number;
    enabled?: boolean;
  }>,
): string {
  if (templates.length === 0) {
    return `# Example template

Optional description for players.

\`\`\`meta
when: Wed 19:00
capacity: 16
\`\`\`
`;
  }

  return templates
    .map((t) => {
      const localTime =
        typeof t.local_time === "string"
          ? normalizeLocalTime(t.local_time)
          : formatUtcTime(t.local_time);
      const days =
        t.days_of_week.length === 7
          ? "Daily"
          : t.days_of_week.map(weekdayName).join(", ");

      const meta: string[] = [];
      if (t.id) {
        meta.push(`id: ${t.id}`);
      }
      meta.push(`when: ${days} ${localTime}`);
      if (t.duration_minutes != null) {
        meta.push(`duration: ${t.duration_minutes}`);
      }
      if (t.capacity != null) {
        meta.push(`capacity: ${t.capacity}`);
      }
      if (t.reserve_capacity != null) {
        meta.push(`reserve: ${t.reserve_capacity}`);
      }
      const announce = t.announce_offset_minutes ?? DEFAULT_ANNOUNCE;
      if (announce !== DEFAULT_ANNOUNCE) {
        meta.push(`announce: ${formatDuration(announce)}`);
      }
      if (t.info_url) {
        meta.push(`url: ${t.info_url}`);
      }
      if (t.banner_url) {
        meta.push(`banner: ${t.banner_url}`);
      }
      if (t.enabled === false) {
        meta.push("enabled: false");
      }

      const desc = (t.description ?? "").trim().replace(NEEDS_ESCAPE, "\\");
      const parts = [`# ${t.title.trim()}`];
      if (desc) {
        parts.push("", desc);
      }
      parts.push("", "```meta", ...meta, "```", "");
      return parts.join("\n");
    })
    .join("\n");
}

/** Parse a Markdown schedule document into template fields. */
export function parseTemplatesMarkdown(
  source: string,
): TemplateMarkdownParseResult {
  const errors: TemplateMarkdownParseError[] = [];
  const templates: TemplateMarkdownFields[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");

  type Section = {
    title: string;
    titleLine: number;
    startLine: number;
    endLine: number;
  };

  const sections: Section[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = H1.exec(lines[i]);
    if (!m) {
      continue;
    }
    if (sections.length > 0) {
      sections[sections.length - 1].endLine = i;
    }
    sections.push({
      title: m[1].trim(),
      titleLine: i + 1,
      startLine: i + 1,
      endLine: lines.length,
    });
  }

  if (sections.length === 0) {
    if (source.trim() === "") {
      return { ok: true, templates: [] };
    }
    return {
      ok: false,
      errors: [
        {
          message:
            "No templates found. Start each template with an H1 heading (`# Title`).",
        },
      ],
    };
  }

  for (const section of sections) {
    if (!section.title) {
      errors.push({
        message: "Template heading is empty",
        line: section.titleLine,
      });
      continue;
    }

    const bodyLines = lines.slice(section.startLine, section.endLine);
    const meta = extractMeta(bodyLines, section.startLine + 1);
    if (!meta.ok) {
      errors.push({
        ...meta.error,
        title: section.title,
      });
      continue;
    }

    const description = meta.description.trim().replace(ESCAPED, "") || null;
    const fields = meta.fields;
    const when = fields.when;
    if (!when) {
      errors.push({
        message: "Missing required meta field `when` (e.g. `Wed 19:00`)",
        line: meta.metaStartLine,
        title: section.title,
      });
      continue;
    }

    const parsedWhen = parseWhen(when);
    if (!parsedWhen.ok) {
      errors.push({
        message: parsedWhen.message,
        line: meta.fieldLines.when ?? meta.metaStartLine,
        title: section.title,
      });
      continue;
    }

    let announceOffsetMinutes = DEFAULT_ANNOUNCE;
    if (fields.announce != null && fields.announce !== "") {
      const a = parseAnnounce(fields.announce);
      if (!a.ok) {
        errors.push({
          message: a.message,
          line: meta.fieldLines.announce ?? meta.metaStartLine,
          title: section.title,
        });
        continue;
      }
      announceOffsetMinutes = a.minutes;
    }

    const duration = parseOptionalInt(fields.duration, "duration", {
      min: 1,
    });
    if (duration.error) {
      errors.push({
        message: duration.error,
        line: meta.fieldLines.duration ?? meta.metaStartLine,
        title: section.title,
      });
      continue;
    }

    const capacity = parseOptionalInt(fields.capacity, "capacity", {
      min: 0,
    });
    if (capacity.error) {
      errors.push({
        message: capacity.error,
        line: meta.fieldLines.capacity ?? meta.metaStartLine,
        title: section.title,
      });
      continue;
    }

    const reserve = parseOptionalInt(fields.reserve, "reserve", { min: 0 });
    if (reserve.error) {
      errors.push({
        message: reserve.error,
        line: meta.fieldLines.reserve ?? meta.metaStartLine,
        title: section.title,
      });
      continue;
    }

    let enabled = true;
    if (fields.enabled != null && fields.enabled !== "") {
      const e = parseBool(fields.enabled);
      if (e === null) {
        errors.push({
          message: `Invalid enabled value: ${JSON.stringify(fields.enabled)} (use true/false)`,
          line: meta.fieldLines.enabled ?? meta.metaStartLine,
          title: section.title,
        });
        continue;
      }
      enabled = e;
    }

    let infoUrl: string | null = null;
    if (fields.url != null && fields.url !== "") {
      try {
        infoUrl = new URL(fields.url).toString();
      } catch {
        errors.push({
          message: `Invalid url: ${JSON.stringify(fields.url)}`,
          line: meta.fieldLines.url ?? meta.metaStartLine,
          title: section.title,
        });
        continue;
      }
    }

    let bannerUrl: string | null | undefined;
    if (fields.banner != null) {
      if (fields.banner === "") {
        bannerUrl = null;
      } else {
        try {
          const url = new URL(fields.banner);
          if (url.protocol !== "https:") {
            throw new Error("https");
          }
          bannerUrl = url.toString();
        } catch {
          errors.push({
            message: `Invalid banner: ${JSON.stringify(fields.banner)}`,
            line: meta.fieldLines.banner ?? meta.metaStartLine,
            title: section.title,
          });
          continue;
        }
      }
    }

    const id =
      fields.id != null && fields.id.trim() !== ""
        ? fields.id.trim()
        : undefined;

    templates.push({
      id,
      title: section.title,
      description,
      info_url: infoUrl,
      ...(bannerUrl !== undefined && { banner_url: bannerUrl }),
      days_of_week: parsedWhen.days_of_week,
      local_time: parsedWhen.local_time,
      duration_minutes: duration.value,
      capacity: capacity.value,
      reserve_capacity: reserve.value,
      announce_offset_minutes: announceOffsetMinutes,
      enabled,
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, templates };
}

function extractMeta(
  bodyLines: string[],
  absoluteStartLine: number,
):
  | {
      ok: true;
      description: string;
      fields: Record<string, string>;
      fieldLines: Record<string, number>;
      metaStartLine: number;
    }
  | { ok: false; error: TemplateMarkdownParseError } {
  let fenceOpen = -1;
  let fenceClose = -1;
  for (let i = 0; i < bodyLines.length; i++) {
    if (fenceOpen < 0 && META_FENCE.test(bodyLines[i])) {
      fenceOpen = i;
      continue;
    }
    if (fenceOpen >= 0 && META_CLOSE.test(bodyLines[i])) {
      fenceClose = i;
      break;
    }
  }

  if (fenceOpen < 0) {
    return {
      ok: false,
      error: {
        message: "Missing ```meta block with schedule fields",
        line: absoluteStartLine,
      },
    };
  }
  if (fenceClose < 0) {
    return {
      ok: false,
      error: {
        message: "Unclosed ```meta block",
        line: absoluteStartLine + fenceOpen,
      },
    };
  }

  const before = bodyLines.slice(0, fenceOpen).join("\n");
  const after = bodyLines.slice(fenceClose + 1).join("\n");
  const description = [before, after].filter((s) => s.trim()).join("\n\n");

  const fields: Record<string, string> = {};
  const fieldLines: Record<string, number> = {};
  for (let i = fenceOpen + 1; i < fenceClose; i++) {
    const raw = bodyLines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const colon = trimmed.indexOf(":");
    if (colon <= 0) {
      return {
        ok: false,
        error: {
          message: `Invalid meta line (expected key: value): ${JSON.stringify(trimmed)}`,
          line: absoluteStartLine + i,
        },
      };
    }
    const key = trimmed.slice(0, colon).trim().toLowerCase();
    const value = trimmed.slice(colon + 1).trim();
    fields[key] = value;
    fieldLines[key] = absoluteStartLine + i;
  }

  return {
    ok: true,
    description,
    fields,
    fieldLines,
    metaStartLine: absoluteStartLine + fenceOpen,
  };
}

function parseWhen(
  raw: string,
):
  | { ok: true; days_of_week: number[]; local_time: string }
  | { ok: false; message: string } {
  const m = /^(.+?)\s+(\d{1,2}:\d{2}(?::\d{2})?)$/.exec(raw.trim());
  if (!m) {
    return {
      ok: false,
      message: `Invalid when: ${JSON.stringify(raw)} (expected e.g. Wed 19:00, Mon, Wed 19:00 or Daily 19:00)`,
    };
  }
  const daysRaw = m[1].replace(/,/g, " ").trim().toLowerCase();
  const timeRaw = m[2];

  const days = EVERY_DAY_ALIASES.includes(daysRaw)
    ? EVERY_DAY
    : daysRaw
        .split(/\s+/)
        .map((d) => (/^[1-7]$/.test(d) ? Number(d) : WEEKDAY_ALIASES[d]));
  if (days.some((d) => d == null)) {
    return {
      ok: false,
      message: `Unknown weekday in when: ${JSON.stringify(m[1])}`,
    };
  }

  try {
    return {
      ok: true,
      days_of_week: [...new Set(days)].sort(),
      local_time: normalizeLocalTime(timeRaw),
    };
  } catch {
    return {
      ok: false,
      message: `Invalid time in when: ${JSON.stringify(timeRaw)}`,
    };
  }
}

function parseAnnounce(
  raw: string,
): { ok: true; minutes: number } | { ok: false; message: string } {
  const minutes = parseDuration(raw);
  if (minutes === null) {
    return {
      ok: false,
      message: `Invalid announce: ${JSON.stringify(raw)} (use minutes or e.g. 24h, 1d 12h)`,
    };
  }
  if (minutes > 60 * 24 * 30) {
    return {
      ok: false,
      message: `announce out of range: ${minutes} minutes (max 30d)`,
    };
  }
  return { ok: true, minutes };
}

function parseOptionalInt(
  raw: string | undefined,
  label: string,
  opts: { min: number },
): { value: number | null; error?: string } {
  if (
    raw == null ||
    raw === "" ||
    raw === "-" ||
    raw.toLowerCase() === "none"
  ) {
    return { value: null };
  }
  if (!/^\d+$/.test(raw)) {
    return { value: null, error: `Invalid ${label}: ${JSON.stringify(raw)}` };
  }
  const n = Number(raw);
  if (n < opts.min) {
    return {
      value: null,
      error: `Invalid ${label}: must be >= ${opts.min}`,
    };
  }
  return { value: n };
}

function parseBool(raw: string): boolean | null {
  const s = raw.trim().toLowerCase();
  if (s === "true" || s === "yes" || s === "1" || s === "on") {
    return true;
  }
  if (s === "false" || s === "no" || s === "0" || s === "off") {
    return false;
  }
  return null;
}

function normalizeLocalTime(s: string): string {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m) {
    throw new Error(`invalid localTime: ${JSON.stringify(s)}`);
  }
  const h = Number(m[1]);
  const min = Number(m[2]);
  const sec = Number(m[3] ?? "0");
  if (h < 0 || h > 23 || min < 0 || min > 59 || sec < 0 || sec > 59) {
    throw new Error(`invalid localTime: ${JSON.stringify(s)}`);
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

function formatUtcTime(d: Date): string {
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
