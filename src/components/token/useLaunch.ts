"use client";

import { useEffect, useState } from "react";
import type { LaunchResponse } from "@/app/api/token/[mint]/launch/route";
import { getJson } from "@/lib/client/api";

export interface LaunchState {
  launch: LaunchResponse | null;
  error: string | null;
  /** A reading is under way. */
  reading: boolean;
  retry: () => void;
}

/**
 * The block a token was created in. Reading it costs the server a long list of signatures,
 * so it starts only once `start` is true: after the picture has its first transfers.
 */
export function useLaunch(mint: string, start: boolean): LaunchState {
  const [launch, setLaunch] = useState<LaunchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Once started it stays started: a later page of activity must not start a second reading.
  const [started, setStarted] = useState(false);
  if (start && !started) setStarted(true);

  useEffect(() => {
    if (!started) return;
    const stop = new AbortController();
    getJson<LaunchResponse>(`/api/token/${mint}/launch`, stop.signal).then(
      (res) => {
        setLaunch(res);
        setError(null);
      },
      (err: Error) => {
        if (err.name !== "AbortError") setError(err.message || "The creation block could not be read.");
      },
    );
    return () => stop.abort();
  }, [mint, started, attempt]);

  const current = launch && launch.mint === mint ? launch : null;
  return {
    launch: current,
    error: current ? null : error,
    reading: started && !current && !error,
    retry: () => {
      setError(null);
      setAttempt((n) => n + 1);
    },
  };
}
