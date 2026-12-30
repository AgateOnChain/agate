"use client";

import { useEffect, useRef, useState } from "react";
import type { PriceResponse } from "@/partner/routes/price";
import type { Period } from "@/lib/market/candles";
import { getJson, waitFor } from "@/lib/client/api";
import { PRICE_FAILED, PRICE_FRESH_MS, PRICE_KEEP_MS } from "@/lib/market/price";

export interface PriceState {
  data: PriceResponse | null;
  /** Another period was chosen and is not here yet. `data` is still the one before it. */
  switching: boolean;
  /** The reading failed, in a sentence. Null while the history that was asked for is shown. */
  error: string | null;
  /** The source asked for a pause: what it said, and the reader's clock in ms at which Agate asks again by itself. */
  waiting: { message: string; until: number } | null;
  /** The reader's clock when the state was last looked at, in ms. For "read 4 min ago" and the countdown. */
  now: number;
  retry: () => void;
}

/**
 * A token's price history. The market source allows Agate only a few readings a minute for
 * all of its visitors, so nothing is read before `start` is true, a busy source is waited
 * for in the open, and a history is read again only every five minutes while the tab is in front.
 */
export function usePrice(mint: string, start: boolean, period: Period | null = null): PriceState {
  const [data, setData] = useState<PriceResponse | null>(null);
  /** The choice `data` answers. */
  const [loaded, setLoaded] = useState<Period | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<PriceState["waiting"]>(null);
  const [now, setNow] = useState(0);
  const [attempt, setAttempt] = useState(0);
  // Once started it stays started: scrolling away and back must not start a second reading.
  const [started, setStarted] = useState(false);
  if (start && !started) setStarted(true);
  /** How often Agate has asked again by itself since the last answer or the reader's own try. */
  const tries = useRef(0);

  useEffect(() => {
    if (!started) return;
    const stop = new AbortController();
    let timer = 0;
    getJson<PriceResponse>(`/api/token/${mint}/price${period ? `?period=${period}` : ""}`, stop.signal, 0).then(
      (res) => {
        tries.current = 0;
        setData(res);
        setLoaded(period);
        setError(null);
        setWaiting(null);
        setNow(Date.now());
      },
      (err: Error) => {
        if (err.name === "AbortError") return;
        const t = Date.now();
        setNow(t);
        const pause = waitFor(err, tries.current);
        if (pause !== null) {
          tries.current += 1;
          setWaiting({ message: err.message, until: t + pause * 1000 });
          timer = window.setTimeout(() => setAttempt((n) => n + 1), pause * 1000);
          return;
        }
        setWaiting(null);
        setError(err.message || PRICE_FAILED);
        // An older history stays while the server would still serve it. Its own time is shown with it.
        setData((old) => (old && t - old.fetchedAt <= PRICE_KEEP_MS ? old : null));
      },
    );
    return () => {
      stop.abort();
      window.clearTimeout(timer);
    };
  }, [mint, started, attempt, period]);

  // Read again every five minutes while the tab is in front. A tab in the background asks for nothing.
  useEffect(() => {
    if (!started) return;
    let last = Date.now();
    const again = () => {
      if (document.visibilityState !== "visible") return;
      setNow(Date.now());
      if (Date.now() - last < PRICE_FRESH_MS) return;
      last = Date.now();
      tries.current = 0;
      setAttempt((n) => n + 1);
    };
    const id = window.setInterval(again, 30_000);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", again);
    };
  }, [started]);

  const switching = data !== null && loaded !== period;

  // While waiting, the clock runs by the second for the countdown.
  const counting = waiting !== null && (data === null || switching);
  useEffect(() => {
    if (!counting) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [counting]);

  return {
    data,
    switching,
    error: data && !switching ? null : error,
    waiting: data && !switching ? null : waiting,
    now,
    retry: () => {
      tries.current = 0;
      setError(null);
      setWaiting(null);
      setAttempt((n) => n + 1);
    },
  };
}
