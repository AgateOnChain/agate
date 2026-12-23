"use client";

import type { ApiError } from "@/lib/solana/types";

export class ApiFailure extends Error {
  code: ApiError["error"]["code"];
  retryAfter?: number;
  constructor(e: ApiError["error"]) {
    super(e.message);
    this.name = "ApiFailure";
    this.code = e.code;
    this.retryAfter = e.retryAfter;
  }
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      reject(new DOMException("Aborted", "AbortError"));
    });
  });

/**
 * GET a JSON API route. A busy provider is retried twice after the pause the
 * server suggests, so a short rate limit does not surface as an error.
 * A caller that shows the waiting itself passes `retries` as 0 and gets the failure at once.
 */
export async function getJson<T>(url: string, signal?: AbortSignal, retries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    let res: Response;
    try {
      res = await fetch(url, { signal, headers: { accept: "application/json" } });
    } catch (err) {
      if ((err as Error).name === "AbortError") throw err;
      throw new ApiFailure({ code: "PROVIDER_ERROR", message: "The connection to Agate was interrupted. Check your network and try again." });
    }
    if (res.ok) return (await res.json()) as T;
    let body: ApiError | null = null;
    try {
      body = (await res.json()) as ApiError;
    } catch {
      body = null;
    }
    const error = body?.error ?? { code: "PROVIDER_ERROR" as const, message: `The request failed with status ${res.status}.` };
    const retryable = error.code === "PROVIDER_LIMIT" || error.code === "TIMEOUT";
    if (retryable && attempt < retries) {
      attempt += 1;
      await wait(Math.min(8, error.retryAfter ?? 3) * 1000 * attempt, signal);
      continue;
    }
    throw new ApiFailure(error);
  }
}
