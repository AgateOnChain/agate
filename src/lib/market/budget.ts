/**
 * How many calls went to the market source in the last minute.
 *
 * Without a key the source allows about five calls a minute for each sending address,
 * whatever they ask for. One count for everything this server sends is what keeps the
 * trending list and the price histories together under that number.
 */

export interface CallBudget {
  /** Seconds until a call may go out, in whole seconds. 0 when one may go out now. Counts nothing. */
  wait(): number;
  /** Counts a call that is being sent now. */
  count(): void;
  /** Lets nothing out for this many milliseconds: the source said it is asked too often. */
  pause(ms: number): void;
}

/** What the source allows without a key, read in its documentation on 23 December 2026. */
export const MARKET_CALLS_PER_MINUTE = 5;

/** How long nothing is asked after the source said that it is asked too often. */
export const SOURCE_PAUSE_MS = 60_000;

/** Thrown by a fetcher when the source answers that it is being asked too often. */
export class SourceLimitError extends Error {
  constructor() {
    super("market: the source says it is asked too often");
    this.name = "SourceLimitError";
  }
}

/** Thrown by a fetcher when the source turns the server away: the address is blocked, or the key is not accepted. */
export class SourceRefusedError extends Error {
  constructor(label: string, status: number) {
    super(`${label}: turned away with status ${status}`);
    this.name = "SourceRefusedError";
  }
}

const MINUTE = 60_000;

/** A count that lets at most `perMinute` calls, at least one, out in any sixty seconds. */
export function createCallBudget(perMinute: number = MARKET_CALLS_PER_MINUTE, now: () => number = Date.now): CallBudget {
  /** When the calls of the last minute went out, oldest first. */
  const sent: number[] = [];
  let pausedUntil = -Infinity;
  return {
    wait() {
      const t = now();
      while (sent.length > 0 && t - sent[0] >= MINUTE) sent.shift();
      // The oldest call that still counts is less than a minute old, so a full minute is at least a second away.
      const full = sent.length < perMinute ? 0 : Math.ceil((sent[0] + MINUTE - t) / 1000);
      return Math.max(full, Math.ceil((pausedUntil - t) / 1000));
    },
    count() {
      sent.push(now());
    },
    pause(ms) {
      pausedUntil = Math.max(pausedUntil, now() + ms);
    },
  };
}
