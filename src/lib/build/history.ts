/**
 * What the project's git history says about how it is being built. `npm run build-log` writes the
 * numbers into src/content/build-log.json from the repository itself; nothing here is typed in by hand.
 * What came after that file was written is added from GitHub, see live.ts.
 */

export interface Commit {
  hash: string;
  title: string;
  /** When it was written, with its offset. */
  at: string;
}

export interface BuildLog {
  /** The day the history was read, as 2026-12-24. */
  readOn: string;
  /** The newest commit it holds. */
  at: string;
  total: number;
  /** Tests that passed when the history was read. */
  tests: number;
  /** Commits by day. A day without one is left out. */
  days: Record<string, number>;
  /** The newest commits, newest first, without the ones that only refresh this record. */
  latest: Commit[];
}

export interface Day {
  date: string;
  weekday: string;
  count: number;
}

const DAY = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const text = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The last days up to the day of the reading, oldest first, with the ones on which nothing happened. */
export function lastDays(log: BuildLog, count: number): Day[] {
  const end = Date.parse(log.readOn);
  return Array.from({ length: count }, (_, i) => {
    const ms = end - (count - 1 - i) * DAY;
    const date = text(ms);
    return { date, weekday: WEEKDAYS[new Date(ms).getUTCDay()], count: log.days[date] ?? 0 };
  });
}

/** GitHub gives every time in UTC. The recorded days follow the clock the commits were made by, so the added ones do too. */
const CLOCK = new Intl.DateTimeFormat("sv-SE", { timeZone: "CET", dateStyle: "short", timeStyle: "medium" });

/** A moment as 2026-12-28T16:06:10+01:00, on the project's clock. */
export function onClock(ms: number): string {
  const whole = Math.floor(ms / 1000) * 1000;
  const local = CLOCK.format(whole).replace(" ", "T");
  const hours = Math.round((Date.parse(`${local}Z`) - whole) / 3_600_000);
  return `${local}+${String(hours).padStart(2, "0")}:00`;
}

/** The commit that stores the record. It counts, but says nothing about the product, so it is not listed. */
const OWN = "Refresh the build log";
const LATEST = 6;

/** The record with the commits made after it, newest first, as of `now`. */
export function countCommits(log: BuildLog, newer: Commit[], now: number): BuildLog {
  const added = newer.map((c) => ({ ...c, at: onClock(Date.parse(c.at)) }));
  const days = { ...log.days };
  for (const c of added) {
    const day = c.at.slice(0, 10);
    days[day] = (days[day] ?? 0) + 1;
  }
  return {
    ...log,
    readOn: onClock(now).slice(0, 10),
    at: added[0]?.hash ?? log.at,
    total: log.total + added.length,
    days,
    latest: [...added.filter((c) => c.title !== OWN), ...log.latest].slice(0, LATEST),
  };
}

export const activeDays = (log: BuildLog): number => Object.keys(log.days).length;

/** The most days in a row with at least one commit. */
export function longestRun(log: BuildLog): number {
  let best = 0;
  let run = 0;
  let previous = Number.NaN;
  for (const date of Object.keys(log.days).sort()) {
    const ms = Date.parse(date);
    run = ms - previous === DAY ? run + 1 : 1;
    best = Math.max(best, run);
    previous = ms;
  }
  return best;
}

export const since = (log: BuildLog): string => Object.keys(log.days).sort()[0] ?? log.readOn;

/** 2026-12-02 as "2 December 2026". */
export function longDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
