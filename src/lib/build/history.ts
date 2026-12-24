/**
 * What the project's git history says about how it is being built. `npm run build-log` writes the
 * numbers into src/content/build-log.json from the repository itself; nothing here is typed in by hand.
 */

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
  latest: { hash: string; title: string; at: string }[];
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
