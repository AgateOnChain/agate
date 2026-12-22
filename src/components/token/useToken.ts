"use client";

import { useEffect, useState } from "react";
import type { TokenResponse } from "@/app/api/token/[mint]/route";
import { getJson } from "@/lib/client/api";

/** Reads a token mint once. `retry` reads it again after a failure. */
export function useToken(mint: string) {
  const [token, setToken] = useState<TokenResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const stop = new AbortController();
    getJson<TokenResponse>(`/api/token/${mint}`, stop.signal).then(
      (t) => {
        setToken(t);
        setError(null);
      },
      (err: Error) => {
        if (err.name !== "AbortError") setError(err.message || "The mint could not be read.");
      },
    );
    return () => stop.abort();
  }, [mint, attempt]);

  return { token: token && token.mint.address === mint ? token : null, error, retry: () => setAttempt((n) => n + 1) };
}
