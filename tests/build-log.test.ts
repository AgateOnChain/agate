import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import log from "@/content/build-log.json";
import { activeDays, lastDays, longestRun, longDate, type BuildLog } from "@/lib/build/history";

const base: BuildLog = { readOn: "2026-12-24", at: "abc1234", total: 6, tests: 1, days: { "2026-12-20": 1, "2026-12-22": 2, "2026-12-23": 3 }, latest: [] };

describe("the days before a reading", () => {
  it("counts seven days up to the day of the reading, with the days on which nothing happened", () => {
    expect(lastDays(base, 7)).toEqual([
      { date: "2026-12-18", weekday: "Fri", count: 0 },
      { date: "2026-12-19", weekday: "Sat", count: 0 },
      { date: "2026-12-20", weekday: "Sun", count: 1 },
      { date: "2026-12-21", weekday: "Mon", count: 0 },
      { date: "2026-12-22", weekday: "Tue", count: 2 },
      { date: "2026-12-23", weekday: "Wed", count: 3 },
      { date: "2026-12-24", weekday: "Thu", count: 0 },
    ]);
  });

  it("crosses the end of a month and a year", () => {
    expect(lastDays({ ...base, readOn: "2027-01-02" }, 4).map((d) => d.date)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });

  it("never counts more than there is, whatever the days are", async () => {
    const day = fc.integer({ min: 0, max: 400 }).map((n) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10));
    await fc.assert(
      fc.property(fc.dictionary(day, fc.integer({ min: 1, max: 50 })), day, (days, readOn) => {
        const total = Object.values(days).reduce((a, b) => a + b, 0);
        const week = lastDays({ ...base, days, total, readOn }, 7);
        expect(week).toHaveLength(7);
        expect(week.reduce((a, d) => a + d.count, 0)).toBeLessThanOrEqual(total);
        expect(longestRun({ ...base, days })).toBeLessThanOrEqual(activeDays({ ...base, days }));
      }),
    );
  });
});

describe("runs of days", () => {
  it("counts days with commits, and the longest run without a day between", () => {
    expect(activeDays(base)).toBe(3);
    expect(longestRun(base)).toBe(2);
    expect(longestRun({ ...base, days: {} })).toBe(0);
  });

  it("writes a date out", () => {
    expect(longDate("2026-12-02")).toBe("2 December 2026");
  });
});

describe("the recorded history", () => {
  const recorded: BuildLog = log;

  it("adds up", () => {
    expect(Object.values(recorded.days).reduce((a, b) => a + b, 0)).toBe(recorded.total);
    expect(recorded.latest.map((c) => c.title)).not.toContain("Refresh the build log");
    expect(recorded.latest.map((c) => c.at)).toEqual(recorded.latest.map((c) => c.at).toSorted().toReversed());
    expect(recorded.latest.length).toBeLessThanOrEqual(recorded.total);
    expect(Object.keys(recorded.days).every((d) => d <= recorded.readOn)).toBe(true);
  });

  it("holds the text of the commits and nothing about who or where", () => {
    const text = readFileSync("src/content/build-log.json", "utf8");
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.\w|\/Users\/|\/home\//);
    for (const c of recorded.latest) expect(Object.keys(c).sort()).toEqual(["at", "hash", "title"]);
  });
});
