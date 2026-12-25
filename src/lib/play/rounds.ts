/*
 * A contest is a row of rounds of 48 hours. Every round starts from zero, and whoever leads it when it
 * ends wins its prize. Without a contest the ranking is only the ranking.
 */

export const ROUND_HOURS = 48;
const ROUND_MS = ROUND_HOURS * 3_600_000;

export interface Contest {
  /** When the first round began, in milliseconds since 1970. */
  start: number;
  /** What the rounds that begin from now on are worth, such as "0.2 SOL". */
  prize: string;
}

export interface Round {
  /** The first round is 1. */
  number: number;
  ends: number;
}

export const isPrize = (x: unknown): x is string => typeof x === "string" && /^\d{1,4}(\.\d{1,8})? (SOL|BTC)$/.test(x);

export function contestFrom(raw: unknown): Contest | null {
  if (typeof raw !== "string") return null;
  try {
    const { start, prize } = JSON.parse(raw) as Partial<Contest>;
    return Number.isSafeInteger(start) && isPrize(prize) ? { start: start!, prize } : null;
  } catch {
    return null;
  }
}

/** The round that runs at a moment, or null before the first. */
export function roundAt(contest: Contest, now: number): Round | null {
  const past = Math.floor((now - contest.start) / ROUND_MS);
  return past < 0 ? null : { number: past + 1, ends: contest.start + (past + 1) * ROUND_MS };
}
