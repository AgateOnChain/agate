import { parseTrending, TRENDING_LIMIT, type TrendingToken } from "./trending";

/** The market source could not be read. The message is written for the visitor and never repeats what the source sent. */
export class MarketError extends Error {
  constructor(message = "The trending list could not be read from GeckoTerminal just now.") {
    super(message);
    this.name = "MarketError";
  }
}

/** How long one reading of the source is served to everyone. */
export const TRENDING_FRESH_MS = 5 * 60_000;
/** How old a list may be when it stands in for a source that fails. Past that it is no longer "the last hour". */
export const TRENDING_KEEP_MS = 60 * 60_000;

export interface TrendingSnapshot {
  tokens: TrendingToken[];
  /** When the source was read, in ms. A copy served later keeps this time. */
  fetchedAt: number;
}

export interface ReaderOptions {
  /** One page of the source's answer, already parsed as JSON. Rejects when the source cannot be read. */
  fetchPage(page: number): Promise<unknown>;
  now?: () => number;
  /** How long a list is served without asking again. */
  freshMs?: number;
  /** How old a list may be when it stands in for a source that fails. Past that it is no longer "the last hour". */
  keepMs?: number;
  /** How long a failing source is left alone. */
  retryMs?: number;
  maxPages?: number;
  limit?: number;
}

/**
 * Reads the trending list at most once per `freshMs`, however many visitors ask.
 * The source is free and shared: a single copy on the server is what keeps Agate
 * a polite client of it.
 */
export function createTrendingReader(opts: ReaderOptions): () => Promise<TrendingSnapshot> {
  const now = opts.now ?? Date.now;
  const freshMs = opts.freshMs ?? TRENDING_FRESH_MS;
  const keepMs = opts.keepMs ?? TRENDING_KEEP_MS;
  const retryMs = opts.retryMs ?? 30_000;
  const maxPages = opts.maxPages ?? 3;
  const limit = opts.limit ?? TRENDING_LIMIT;

  let copy: TrendingSnapshot | null = null;
  let failedAt = -Infinity;
  let running: Promise<TrendingSnapshot> | null = null;

  async function load(): Promise<TrendingSnapshot> {
    const fetchedAt = now();
    const pages: unknown[] = [];
    let tokens: TrendingToken[] = [];
    for (let page = 1; page <= maxPages; page += 1) {
      let body: unknown;
      try {
        body = await opts.fetchPage(page);
      } catch (err) {
        // The first pages are worth showing without the later ones.
        if (tokens.length > 0) break;
        throw err;
      }
      pages.push(body);
      tokens = parseTrending(pages, limit);
      const pools = (body as { data?: unknown } | null)?.data;
      if (tokens.length >= limit || !Array.isArray(pools) || pools.length === 0) break;
    }
    if (tokens.length === 0) throw new MarketError();
    return { tokens, fetchedAt };
  }

  /** What to answer when the source cannot be read: the last list while it is still about the last hour. */
  function fallback(): TrendingSnapshot {
    if (copy && now() - copy.fetchedAt <= keepMs) return copy;
    throw new MarketError();
  }

  return async function read(): Promise<TrendingSnapshot> {
    const t = now();
    if (copy && t - copy.fetchedAt < freshMs) return copy;
    if (t - failedAt < retryMs) return fallback();
    if (!running) {
      running = load()
        .then(
          (snap) => {
            copy = snap;
            return snap;
          },
          () => {
            failedAt = now();
            return fallback();
          },
        )
        .finally(() => {
          running = null;
        });
    }
    return running;
  };
}
