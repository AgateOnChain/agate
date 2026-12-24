"use client";

import { useEffect, useState } from "react";
import type { HoldersResponse } from "@/app/api/token/[mint]/holders/route";
import type { TokenResponse } from "@/app/api/token/[mint]/route";
import { getJson } from "@/lib/client/api";

/** What a mint allows, and who holds the most of it. The second reading can take many seconds longer than the first. */
export interface TokenReading extends TokenResponse {
  /** Null while it is being read, and when it could not be read: then `holdersError` says why. */
  holders: HoldersResponse | null;
  holdersError: string | null;
}

interface Answer<T> {
  key: string;
  value: T | null;
  error: string | null;
}

/** Reads one address once per key. An answer to an earlier key is not shown for a later one. */
function useAnswer<T>(url: string, key: string, failed: string): Answer<T> {
  const [answer, setAnswer] = useState<Answer<T>>({ key: "", value: null, error: null });
  useEffect(() => {
    const stop = new AbortController();
    getJson<T>(url, stop.signal).then(
      (value) => setAnswer({ key, value, error: null }),
      (err: Error) => {
        if (err.name !== "AbortError") setAnswer({ key, value: null, error: err.message || failed });
      },
    );
    return () => stop.abort();
  }, [url, key, failed]);
  return answer.key === key ? answer : { key, value: null, error: null };
}

/** Reads a token mint and its largest accounts once. `retry` reads both again after a failure. */
export function useToken(mint: string) {
  const [attempt, setAttempt] = useState(0);
  const key = `${mint}#${attempt}`;
  const token = useAnswer<TokenResponse>(`/api/token/${mint}`, key, "The mint could not be read.");
  const holders = useAnswer<HoldersResponse>(`/api/token/${mint}/holders`, key, "The provider did not return them.");
  const reading: TokenReading | null = token.value && {
    ...token.value,
    labels: { ...token.value.labels, ...holders.value?.labels },
    holders: holders.value,
    holdersError: holders.error,
  };
  return { token: reading, error: token.error, retry: () => setAttempt((n) => n + 1) };
}
