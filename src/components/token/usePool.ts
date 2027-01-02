"use client";

import { useEffect, useState } from "react";
import type { PoolResponse } from "@/partner/routes/pool";
import { getJson } from "@/lib/client/api";

export interface PoolState {
  data: PoolResponse | null;
  error: string | null;
  again: () => void;
}

/** How often the pool is read again while the tab is in front. Every trade changes it. */
const AGAIN_MS = 30_000;

/**
 * The pools a token trades in, once `start` is true. `at` names accounts of exchanges that hold the token, as the
 * question takes them. A reading that fails later leaves the last one standing.
 */
export function usePool(mint: string, at: string, start: boolean): PoolState {
  const [data, setData] = useState<PoolResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const current = data?.mint === mint ? data : null;

  useEffect(() => {
    if (!start) return;
    const stop = new AbortController();
    getJson<PoolResponse>(`/api/token/${mint}/pool${at ? `?at=${at}` : ""}`, stop.signal).then(
      (res) => {
        setData(res);
        setError(null);
      },
      (err: Error) => {
        if (err.name !== "AbortError") setError(err.message || "The pools could not be read.");
      },
    );
    return () => stop.abort();
  }, [mint, at, start, attempt]);

  // Without a pool there is nothing that could have changed.
  const live = start && !!current && current.pools.length > 0;
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => document.visibilityState === "visible" && setAttempt((n) => n + 1), AGAIN_MS);
    return () => window.clearInterval(id);
  }, [live]);

  return { data: current, error: current ? null : error, again: () => (setError(null), setAttempt((n) => n + 1)) };
}
