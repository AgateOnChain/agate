"use client";

import { useEffect, useState } from "react";
import type { TrendingResponse } from "@/app/api/trending/route";
import { getJson } from "@/lib/client/api";
import { TRENDING_FRESH_MS, TRENDING_KEEP_MS } from "@/lib/market/reader";
import type { TrendingToken } from "@/lib/market/trending";

/** The server reads the source every five minutes at most, so asking more often shows nothing new. */
const REFRESH_MS = TRENDING_FRESH_MS;
/** Past this age a list no longer describes "the last hour" and is taken down. */
const KEEP_MS = TRENDING_KEEP_MS;

const NONE: TrendingToken[] = [];

/** The same list for the search suggestions, read once when `wanted` turns true. Empty while it is read and when it cannot be. */
export function useTrendingTokens(wanted: boolean): TrendingToken[] {
  const [tokens, setTokens] = useState(NONE);
  useEffect(() => {
    if (!wanted) return;
    const stop = new AbortController();
    // A failure needs no message here: the field still opens any address, and the Projects page says what went wrong.
    getJson<TrendingResponse>("/api/trending", stop.signal).then(
      (res) => setTokens(res.tokens),
      () => {},
    );
    return () => stop.abort();
  }, [wanted]);
  return tokens;
}

export interface TrendingState {
  data: TrendingResponse | null;
  error: string | null;
  /** The first reading is under way. */
  reading: boolean;
  /** The reader's clock when the list was last looked at, in ms. For "read 4 min ago". */
  now: number;
  retry: () => void;
}

/**
 * The tokens trending in the last hour. Read once when the list is shown, then again
 * every five minutes while the tab is in front. A tab in the background asks for nothing.
 */
export function useTrending(): TrendingState {
  const [data, setData] = useState<TrendingResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const stop = new AbortController();
    getJson<TrendingResponse>("/api/trending", stop.signal).then(
      (res) => {
        setData(res);
        setError(null);
        setNow(Date.now());
      },
      (err: Error) => {
        if (err.name === "AbortError") return;
        const t = Date.now();
        setNow(t);
        setError(err.message || "The trending list could not be read just now.");
        // An older list stays while it still describes the last hour. Its own time is shown with it.
        setData((old) => (old && t - old.fetchedAt <= KEEP_MS ? old : null));
      },
    );
    return () => stop.abort();
  }, [attempt]);

  useEffect(() => {
    let last = Date.now();
    const again = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      if (Date.now() - last < REFRESH_MS) return;
      last = Date.now();
      setAttempt((n) => n + 1);
    };
    const id = window.setInterval(again, 30_000);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", again);
    };
  }, []);

  return {
    data,
    error: data ? null : error,
    reading: !data && !error,
    now,
    retry: () => {
      setError(null);
      setAttempt((n) => n + 1);
    },
  };
}
