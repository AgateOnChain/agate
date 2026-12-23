"use client";

import { useEffect, useMemo, useState } from "react";
import type { BalancesResponse } from "@/app/api/token/[mint]/balances/route";
import { getJson } from "@/lib/client/api";
import { balancesByOwner, type AccountRef, type BalanceRow } from "@/lib/token/balances";

interface Read {
  mint: string;
  rows: Record<string, BalanceRow>;
  /** Every account that was asked for and answered, also those that turned out not to hold this token. */
  asked: ReadonlySet<string>;
}

const NOTHING: Read = { mint: "", rows: {}, asked: new Set() };

/**
 * What the named token accounts hold now, per owner. Accounts are asked for once: when the picture
 * grows, only the new ones are read. A read that fails is not repeated by itself, and the addresses
 * it covered keep the mark "balance not read".
 */
export function useTokenBalances(mint: string, wanted: AccountRef[]): { balances: Record<string, bigint>; failed: boolean } {
  const [read, setRead] = useState<Read>(NOTHING);
  const [failed, setFailed] = useState(false);
  const current = read.mint === mint ? read : NOTHING;

  const missing = useMemo(
    () =>
      wanted
        .map((w) => w.account)
        .filter((a) => !current.asked.has(a))
        .sort()
        .join(","),
    [wanted, current],
  );

  useEffect(() => {
    if (!missing) return;
    const stop = new AbortController();
    // Pages of activity arrive in quick succession. One request covers what they added together.
    const timer = setTimeout(() => {
      getJson<BalancesResponse>(`/api/token/${mint}/balances?accounts=${missing}`, stop.signal).then(
        (res) => {
          setRead((prev) => {
            const base = prev.mint === mint ? prev : NOTHING;
            const asked = new Set(base.asked);
            for (const account of missing.split(",")) asked.add(account);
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
  }, [mint, missing]);

  const balances = useMemo(() => balancesByOwner(wanted, current.rows), [wanted, current]);
  return { balances, failed };
}
