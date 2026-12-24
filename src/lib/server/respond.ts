import "server-only";
import { RateLimiter } from "../cache";
import { NotFoundError } from "../solana/fetch";
import { RpcError } from "../solana/rpc";
import type { ApiError } from "../solana/types";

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
    if (err.detail && err.code !== "PROVIDER_LIMIT") console.warn("[api] provider:", err.detail);
    return fail(err.code, err.message, err.retryAfter);
  }
  // The visitor left or started another search: nothing to report.
  if (err instanceof Error && (err.name === "AbortError" || err.name === "ResponseAborted")) return fail("TIMEOUT", "The request was cancelled.");
  console.error("[api] unexpected error", err);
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

/** Requests one connection may make per minute, by kind. The data sources page prints these. */
export const REQUEST_LIMITS = { account: 60, activity: 45, token: 30, holders: 12, tx: 90, launch: 8, trending: 20, price: 20 } as const;

const limiters = {
  account: new RateLimiter(REQUEST_LIMITS.account, 60_000),
  activity: new RateLimiter(REQUEST_LIMITS.activity, 60_000),
  token: new RateLimiter(REQUEST_LIMITS.token, 60_000),
  // Without a keyed provider this reads every account of a token.
  holders: new RateLimiter(REQUEST_LIMITS.holders, 60_000),
  tx: new RateLimiter(REQUEST_LIMITS.tx, 60_000),
  // One reading of a creation block walks a long list of signatures: a dozen provider requests or more.
  launch: new RateLimiter(REQUEST_LIMITS.launch, 60_000),
  trending: new RateLimiter(REQUEST_LIMITS.trending, 60_000),
  price: new RateLimiter(REQUEST_LIMITS.price, 60_000),
};

/** Per-client request budget. Returns a 429 response when it is used up. */
export function guard(request: Request, bucket: keyof typeof limiters): Response | null {
  const wait = limiters[bucket].check(clientKey(request));
  if (wait === 0) return null;
  return fail("RATE_LIMITED", "Too many requests from this connection. Give it a moment.", wait);
}
