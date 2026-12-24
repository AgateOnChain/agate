"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { BalancesResponse } from "@/app/api/token/[mint]/balances/route";
import { getJson } from "@/lib/client/api";
import { accountsDue, balancesByOwner, type AccountRef, type BalanceRow } from "@/lib/token/balances";

interface Read {
  mint: string;
  rows: Record<string, BalanceRow>;
  /** Every account that was asked for and answered, also those that turned out not to hold this token, with the slot of the transfer that was its latest then. */
  asked: ReadonlyMap<string, number>;
}

const NOTHING: Read = { mint: "", rows: {}, asked: new Map() };

/**
 * What the named token accounts hold now, per owner. An account is asked for once, and again after a
 * later transfer touched it: when the picture grows, only those are read. A read that fails is not repeated by itself, and the addresses
 * it covered keep the mark "balance not read".
 */
export function useTokenBalances(mint: string, wanted: AccountRef[]): { balances: Record<string, bigint>; failed: boolean } {
  const [read, setRead] = useState<Read>(NOTHING);
  const [failed, setFailed] = useState(false);
  const current = read.mint === mint ? read : NOTHING;

  const missing = useMemo(() => accountsDue(wanted, current.asked).sort().join(","), [wanted, current]);
  // Only an account that was read before needs an answer newer than what the caches may hold.
  const after = useMemo(() => wanted.reduce((slot, w) => (current.asked.has(w.account) && current.asked.get(w.account)! < w.moved ? Math.max(slot, w.moved) : slot), 0), [wanted, current]);
  const latest = useRef(wanted);
  useEffect(() => {
    latest.current = wanted;
  });

  useEffect(() => {
    if (!missing) return;
    const stop = new AbortController();
    // Pages of activity arrive in quick succession. One request covers what they added together.
    const timer = setTimeout(() => {
      const moved = new Map(latest.current.map((w) => [w.account, w.moved]));
      getJson<BalancesResponse>(`/api/token/${mint}/balances?accounts=${missing}${after ? `&after=${after}` : ""}`, stop.signal).then(
        (res) => {
          setRead((prev) => {
            const base = prev.mint === mint ? prev : NOTHING;
            const asked = new Map(base.asked);
            for (const account of missing.split(",")) asked.set(account, moved.get(account) ?? 0);
            return { mint, rows: { ...base.rows, ...res.accounts }, asked };
          });
          setFailed(false);
        },
        (err: Error) => {
          if (err.name !== "AbortError") setFailed(true);
        },
      );
    }, 320);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [mint, missing, after]);

  const balances = useMemo(() => balancesByOwner(wanted, current.rows), [wanted, current]);
  return { balances, failed };
}
