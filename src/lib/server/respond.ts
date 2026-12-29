import "server-only";
import { RateLimiter } from "../cache";
import { NotFoundError } from "../solana/fetch";
import { RpcError } from "../solana/rpc";
import type { ApiError } from "../solana/types";
import { note } from "./log";

type Code = ApiError["error"]["code"];

const STATUS: Record<Code, number> = {
  INVALID_INPUT: 400,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  PROVIDER_LIMIT: 503,
  PROVIDER_ERROR: 502,
  TIMEOUT: 504,
};

export function fail(code: Code, message: string, retryAfter?: number): Response {
  const body: ApiError = { error: { code, message, ...(retryAfter ? { retryAfter } : {}) } };
  return Response.json(body, {
    status: STATUS[code],
    headers: {
      "cache-control": "no-store",
      ...(retryAfter ? { "retry-after": String(retryAfter) } : {}),
    },
  });
}

/** Maps anything thrown by the data layer to a structured error. Internal detail stays in the log. */
export function failFrom(err: unknown): Response {
  if (err instanceof NotFoundError) return fail("NOT_FOUND", err.message);
  if (err instanceof RpcError) {
    // The provider's own words go to the log. The visitor gets the message written for them.
    if (err.detail && err.code !== "PROVIDER_LIMIT") note("warn", "[api] provider:", err.detail);
    return fail(err.code, err.message, err.retryAfter);
  }
  // The visitor left or started another search: nothing to report.
  if (err instanceof Error && (err.name === "AbortError" || err.name === "ResponseAborted")) return fail("TIMEOUT", "The request was cancelled.");
  note("error", "[api] unexpected error", err);
  return fail("PROVIDER_ERROR", "Something went wrong while reading from Solana.");
}

/**
 * Successful response with shared-cache headers, in seconds. A `maxAge` of 0 disables caching. For `stale` seconds
 * after that a cache may hand out the old answer while it fetches a new one. Browsers do so too.
 */
export function ok(data: unknown, maxAge: number, stale = maxAge * 3): Response {
  return Response.json(data, {
    headers: {
      "cache-control": maxAge > 0 ? `public, s-maxage=${maxAge}${stale > 0 ? `, stale-while-revalidate=${stale}` : ""}` : "no-store",
    },
  });
}

function clientKey(request: Request): string {
  const h = request.headers;
  const forwarded = h.get("x-vercel-forwarded-for") ?? h.get("x-forwarded-for") ?? h.get("x-real-ip") ?? "";
  return forwarded.split(",")[0].trim() || "local";
}

/**
 * Requests one connection may make per minute. Agate cannot read a question, so every question counts the same.
 * `play` is for handing in runs of the game and `board` for reading its ranking.
 * The data sources page prints these.
 */
export const REQUEST_LIMITS = { ask: 180, trending: 20, commits: 20, play: 30, board: 60 } as const;

const limiters = {
  ask: new RateLimiter(REQUEST_LIMITS.ask, 60_000),
  trending: new RateLimiter(REQUEST_LIMITS.trending, 60_000),
  commits: new RateLimiter(REQUEST_LIMITS.commits, 60_000),
  play: new RateLimiter(REQUEST_LIMITS.play, 60_000),
  board: new RateLimiter(REQUEST_LIMITS.board, 60_000),
};

/** Per-client request budget. Returns a 429 response when it is used up. */
export function guard(request: Request, bucket: keyof typeof limiters): Response | null {
  const wait = limiters[bucket].check(clientKey(request));
  if (wait === 0) return null;
  return fail("RATE_LIMITED", "Too many requests from this connection. Give it a moment.", wait);
}
