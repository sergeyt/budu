import { describe, expect, it } from "vitest";
import {
  parseTemplatesMarkdown,
  serializeTemplatesMarkdown,
} from "@/lib/templateMarkdown";

const SAMPLE = `# Лесенка

Открытая игра. Рейтинг не важен.

\`\`\`meta
id: tpl_1
when: Wed 19:00
duration: 60
capacity: 24
reserve: 6
\`\`\`

# Утренняя Заря

Утренний слот.

\`\`\`meta
when: Сб 10:00
capacity: 4
announce: 48h
enabled: false
url: https://example.com/info
\`\`\`
`;

describe("parseTemplatesMarkdown", () => {
  it("parses free-form sections with EN/RU weekdays", () => {
    const result = parseTemplatesMarkdown(SAMPLE);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.templates).toHaveLength(2);
    expect(result.templates[0]).toMatchObject({
      id: "tpl_1",
      title: "Лесенка",
      description: "Открытая игра. Рейтинг не важен.",
      days_of_week: [3],
      local_time: "19:00",
      duration_minutes: 60,
      capacity: 24,
      reserve_capacity: 6,
      announce_offset_minutes: 1440,
      enabled: true,
      info_url: null,
    });
    expect(result.templates[1]).toMatchObject({
      title: "Утренняя Заря",
      description: "Утренний слот.",
      days_of_week: [6],
      local_time: "10:00",
      capacity: 4,
      announce_offset_minutes: 48 * 60,
      enabled: false,
      info_url: "https://example.com/info",
    });
  });

  it("accepts ISO weekday numbers in when", () => {
    const result = parseTemplatesMarkdown(`# A

\`\`\`meta
when: 1 07:30
\`\`\`
`);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.templates[0].days_of_week).toEqual([1]);
    expect(result.templates[0].local_time).toBe("07:30");
  });

  it.each([
    ["Mon, Wed,Fri", [1, 3, 5]],
    ["вс пн", [1, 7]],
    ["Wed, Wed", [3]],
    ["Daily", [1, 2, 3, 4, 5, 6, 7]],
    ["каждый день", [1, 2, 3, 4, 5, 6, 7]],
  ])("reads several days from %j and writes them back", (days, expected) => {
    const parsed = parseTemplatesMarkdown(
      `# A\n\n\`\`\`meta\nwhen: ${days} 19:00\n\`\`\`\n`,
    );
    if (!parsed.ok) {
      throw new Error(parsed.errors[0].message);
    }
    expect(parsed.templates[0].days_of_week).toEqual(expected);
    expect(
      parseTemplatesMarkdown(serializeTemplatesMarkdown(parsed.templates)),
    ).toEqual(parsed);
  });

  it("returns line-oriented errors for bad meta", () => {
    const result = parseTemplatesMarkdown(`# Broken

\`\`\`meta
when: Blorp 19:00
\`\`\`
`);
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.errors[0].title).toBe("Broken");
    expect(result.errors[0].message).toMatch(/weekday/i);
  });

  it("requires a meta block", () => {
    const result = parseTemplatesMarkdown("# Only a title\n\nNo meta.\n");
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.errors[0].message).toMatch(/meta/i);
  });

  it("parses empty document as zero templates", () => {
    expect(parseTemplatesMarkdown("")).toEqual({ ok: true, templates: [] });
    expect(parseTemplatesMarkdown("   \n")).toEqual({
      ok: true,
      templates: [],
    });
  });
});

describe("banner line", () => {
  it("keeps an https banner and leaves the field out when the line is absent", () => {
    const parsed = parseTemplatesMarkdown(`# Cup

\`\`\`meta
when: Wed 19:00
banner: https://cdn.example/cup.jpg
\`\`\`
`);
    expect(parsed).toMatchObject({
      ok: true,
      templates: [{ banner_url: "https://cdn.example/cup.jpg" }],
    });
    const absent = parseTemplatesMarkdown(`# Cup

\`\`\`meta
when: Wed 19:00
\`\`\`
`);
    expect(absent.ok).toBe(true);
    if (!absent.ok) {
      return;
    }
    expect(absent.templates[0]).not.toHaveProperty("banner_url");
  });
});

describe("serializeTemplatesMarkdown", () => {
  it("round-trips through parse", () => {
    const parsed = parseTemplatesMarkdown(SAMPLE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    const md = serializeTemplatesMarkdown(parsed.templates);
    const again = parseTemplatesMarkdown(md);
    expect(again.ok).toBe(true);
    if (!again.ok) {
      return;
    }
    expect(again.templates).toEqual(parsed.templates);
  });

  it("keeps description lines that look like the format itself", () => {
    const description = "Правила:\n# 1 форма\n\\# два\n```meta\nконец";
    const md = serializeTemplatesMarkdown([
      { title: "Лесенка", description, days_of_week: [3], local_time: "19:00" },
    ]);
    const parsed = parseTemplatesMarkdown(md);
    expect(parsed).toMatchObject({ ok: true, templates: [{ description }] });
    expect(parsed.ok && parsed.templates).toHaveLength(1);
  });

  it("emits a starter example when there are no templates", () => {
    const md = serializeTemplatesMarkdown([]);
    const parsed = parseTemplatesMarkdown(md);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      return;
    }
    expect(parsed.templates[0].title).toBe("Example template");
  });
});
