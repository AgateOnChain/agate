import type { MarketAccess } from "./access";
import { createCallBudget, SOURCE_PAUSE_MS, SourceLimitError, SourceRefusedError } from "./budget";

/**
 * The ways to the market source, tried in order.
 *
 * The open interface allows a few calls a minute and costs nothing. A free key allows more
 * a minute, but only so many in a month, and a list that is read all day would use them up
 * alone. So the open interface is asked first, and the key steps in when that has had its
 * calls of the minute or turns the server away. When the key's month is used up, the open
 * interface still answers.
 */

/** The longest a refused key is left alone. It may be out of calls until the month ends. */
export const LONGEST_KEY_PAUSE_MS = 60 * 60_000;

export interface WaysOptions {
  now?: () => number;
  /** Told about a way that is closed, for the server's log. */
  report?: (err: unknown) => void;
}

/** Sends one question on the first way that is open, and on the next one when the source turns it away there. */
export type AskMarket = <T>(send: (access: MarketAccess) => Promise<T>) => Promise<T>;

export function createWays(accesses: MarketAccess[], opts: WaysOptions = {}): AskMarket {
  const ways = accesses.map((access) => ({ access, budget: createCallBudget(access.callsPerMinute, opts.now), pauseMs: SOURCE_PAUSE_MS }));
  return async function ask(send) {
    for (const way of ways) {
      if (way.budget.wait() > 0) continue;
      way.budget.count();
      try {
        const answer = await send(way.access);
        way.pauseMs = SOURCE_PAUSE_MS;
        return answer;
      } catch (err) {
        // A source that is down is down on every way. Only a closed way is worth another call.
        if (!(err instanceof SourceLimitError || err instanceof SourceRefusedError)) throw err;
        way.budget.pause(way.pauseMs);
        if (way.access.keyed) way.pauseMs = Math.min(way.pauseMs * 2, LONGEST_KEY_PAUSE_MS);
        opts.report?.(err);
      }
    }
    throw new SourceLimitError();
  };
}
