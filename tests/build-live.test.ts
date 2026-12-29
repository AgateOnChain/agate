import { describe, expect, it, vi } from "vitest";
import { countCommits, lastDays, onClock, type BuildLog } from "@/lib/build/history";
import { createHistoryReader } from "@/lib/build/live";

const recorded: BuildLog = {
  readOn: "2026-12-28",
  at: "b96b2fd",
  total: 3,
  tests: 881,
  days: { "2026-12-27": 1, "2026-12-28": 2 },
  latest: [{ hash: "b96b2fd", title: "Take out a wrong contract address", at: "2026-12-28T16:06:10+01:00" }],
};
const NOW = Date.parse("2026-12-29T13:00:00Z");

/** A commit as GitHub's comparison lists it, with the parts Agate must not pass on. */
const item = (n: number, date: string, message = `Change ${n}\n\nMore about it`) => ({
  sha: n.toString(16).padStart(7, "0").padEnd(40, "0"),
  commit: { message, author: { name: "Someone", email: "someone@example.com", date } },
});
const answer = (commits: unknown[], total = commits.length, status = total ? "ahead" : "identical") => ({ status, total_commits: total, commits });

describe("the clock of the history", () => {
  it("writes a UTC time as the clock the recorded days follow, in winter and in summer", () => {
    expect(onClock(Date.parse("2026-12-28T15:06:10Z"))).toBe("2026-12-28T16:06:10+01:00");
    expect(onClock(Date.parse("2027-07-01T22:30:00Z"))).toBe("2027-07-02T00:30:00+02:00");
  });
});

describe("the history up to now", () => {
  it("adds the newer commits to the recorded days and puts them first", async () => {
    const fetchPage = vi.fn(async () => answer([item(1, "2026-12-28T19:43:10Z"), item(2, "2026-12-28T23:30:00Z"), item(3, "2026-12-29T12:40:08Z")]));
    const log = await createHistoryReader({ recorded, fetchPage, now: () => NOW })();
    expect(fetchPage).toHaveBeenCalledExactlyOnceWith("b96b2fd", 1, 100);
    // Half past eleven at night in UTC is already the next day on the project's clock.
    expect(log.days).toEqual({ "2026-12-27": 1, "2026-12-28": 3, "2026-12-29": 2 });
    expect(log.total).toBe(6);
    expect(log.tests).toBe(881);
    expect(log.readOn).toBe("2026-12-29");
    expect(log.latest.map((c) => c.title)).toEqual(["Change 3", "Change 2", "Change 1", "Take out a wrong contract address"]);
    expect(JSON.stringify(log)).not.toMatch(/Someone|@example|More about it/);
    expect(recorded.total).toBe(3);
  });

  it("moves on to today when nothing was committed, so a quiet day is shown as one", async () => {
    const log = await createHistoryReader({ recorded, fetchPage: async () => answer([]), now: () => NOW })();
    expect(log.total).toBe(3);
    expect(lastDays(log, 2)).toEqual([
      { date: "2026-12-28", weekday: "Mon", count: 2 },
      { date: "2026-12-29", weekday: "Tue", count: 0 },
    ]);
  });

  it("counts a commit that only stores the record, but does not list it", () => {
    const log = countCommits(recorded, [{ hash: "49f94ef", title: "Refresh the build log", at: "2026-12-28T15:06:16Z" }], NOW);
    expect(log.total).toBe(4);
    expect(log.latest).toEqual(recorded.latest);
  });

  it("reads every page", async () => {
    const all = Array.from({ length: 130 }, (_, i) => item(i + 1, "2026-12-29T08:00:00Z"));
    const fetchPage = async (_: string, page: number, size: number) => answer(all.slice((page - 1) * size, page * size), all.length);
    const log = await createHistoryReader({ recorded, fetchPage, now: () => NOW })();
    expect(log.total).toBe(133);
    expect(log.latest[0].title).toBe("Change 130");
  });

  it.each([
    ["an incomplete list", answer([item(1, "2026-12-29T08:00:00Z")], 2)],
    ["a rewritten history", answer([item(1, "2026-12-29T08:00:00Z")], 1, "diverged")],
    ["a commit without a date", answer([{ sha: "a".repeat(40), commit: { message: "x" } }])],
    ["something else", { message: "API rate limit exceeded" }],
    ["nothing", null],
  ])("refuses %s", async (_, first) => {
    const fetchPage = async (_base: string, page: number) => (page === 1 ? first : answer([], 2, "ahead"));
    await expect(createHistoryReader({ recorded, fetchPage, now: () => NOW })()).rejects.toThrow();
  });
});

describe("how often GitHub is asked", () => {
  it("asks once for everyone, again after ten minutes, and keeps the last reading while GitHub fails", async () => {
    let t = NOW;
    const fetchPage = vi.fn(async (): Promise<unknown> => answer([item(1, "2026-12-29T08:00:00Z")]));
    const read = createHistoryReader({ recorded, fetchPage, now: () => t });
    await Promise.all([read(), read(), read()]);
    t += 9 * 60_000;
    await read();
    expect(fetchPage).toHaveBeenCalledTimes(1);

    t += 60_000;
    fetchPage.mockRejectedValueOnce(new Error("403"));
    expect((await read()).total).toBe(4);
    expect((await read()).total).toBe(4);
    expect(fetchPage).toHaveBeenCalledTimes(2);

    t += 60_000;
    fetchPage.mockResolvedValueOnce(answer([item(1, "2026-12-29T08:00:00Z"), item(2, "2026-12-29T09:00:00Z")]));
    expect((await read()).total).toBe(5);
  });

  it("leaves a failing GitHub alone for a minute", async () => {
    let t = NOW;
    const fetchPage = vi.fn().mockRejectedValue(new Error("403"));
    const read = createHistoryReader({ recorded, fetchPage, now: () => t });
    await expect(read()).rejects.toThrow();
    await expect(read()).rejects.toThrow();
    expect(fetchPage).toHaveBeenCalledTimes(1);
    t += 60_000;
    await expect(read()).rejects.toThrow();
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });
});
