const UNIT_MINUTES: Record<string, number> = {
  w: 7 * 24 * 60,
  н: 7 * 24 * 60,
  нед: 7 * 24 * 60,
  d: 24 * 60,
  д: 24 * 60,
  дн: 24 * 60,
  h: 60,
  ч: 60,
  m: 1,
  min: 1,
  м: 1,
  мин: 1,
};

/**
 * Parse a Jira-style duration ("1d 12h", "90m", "1д 2ч") into minutes.
 * A bare number means minutes. Returns null when the text is not a duration.
 */
export function parseDuration(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (/^\d+$/.test(s)) {
    return Number(s);
  }
  if (!/^(\d+\s*[a-zа-я]+\s*)+$/.test(s)) {
    return null;
  }
  let minutes = 0;
  for (const [, n, unit] of s.matchAll(/(\d+)\s*([a-zа-я]+)/g)) {
    if (!Object.hasOwn(UNIT_MINUTES, unit)) {
      return null;
    }
    minutes += Number(n) * UNIT_MINUTES[unit];
  }
  return minutes;
}

const UNIT_LABELS = {
  en: { d: "d", h: "h", m: "m" },
  ru: { d: "д", h: "ч", m: "м" },
};

/** 1500 → "1d 1h". Weeks are shown as days; zero is "0m". */
export function formatDuration(
  minutes: number,
  locale: "en" | "ru" = "en",
): string {
  const u = UNIT_LABELS[locale];
  const d = Math.floor(minutes / (24 * 60));
  const h = Math.floor((minutes % (24 * 60)) / 60);
  const m = minutes % 60;
  return (
    [d && `${d}${u.d}`, h && `${h}${u.h}`, m && `${m}${u.m}`]
      .filter(Boolean)
      .join(" ") || `0${u.m}`
  );
}
