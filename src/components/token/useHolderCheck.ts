"use client";

import { useEffect, useMemo, useState } from "react";
import type { OriginsResponse } from "@/partner/routes/origins";
import { getJson } from "@/lib/client/api";
import type { Origin } from "@/lib/solana/origin";
import { checkHolders, CHECK_WALLETS, ORIGINS_MAX, type HolderCheck, type Holding } from "@/lib/token/check";
import type { Concentration } from "@/lib/token/holders";
import type { LaunchState } from "./useLaunch";

export interface HolderCheckState {
  /** What is known so far. Null until the largest owners are read. */
  check: HolderCheck | null;
  /** The wallets the check is about, largest first, also those that are not read yet. */
  wallets: Holding[];
  /** Wallets are still being read. */
  reading: boolean;
  /** Asks again about the wallets that could not be read. */
  retry: () => void;
}

const NOBODY: Holding[] = [];
/** How many questions run at the same time. */
const LANES = 2;

/**
 * Looks at a token's largest wallets in small questions, two at a time, so the first answers show while the
 * rest are still being read. What cannot be read stays unread, and the check says how many that are.
 */
export function useHolderCheck(conc: Concentration | null, launch: LaunchState): HolderCheckState {
  const [read, setRead] = useState<{ origins: Record<string, Origin>; at: number }>({ origins: {}, at: 0 });
  const [attempt, setAttempt] = useState(0);
  const wallets = useMemo(
    () => conc?.groups.flatMap((g) => (g.owner && !g.programHeld ? [{ address: g.owner, amount: g.amount }] : [])).slice(0, CHECK_WALLETS) ?? NOBODY,
    [conc],
  );
  const round = `${attempt}:${wallets.map((w) => w.address).join(",")}`;
  const [finished, setFinished] = useState("");

  useEffect(() => {
    const stop = new AbortController();
    const [, list] = round.split(":");
    void (async () => {
      const addresses = list ? list.split(",") : [];
      let next = 0;
      const lane = async () => {
        while (next < addresses.length) {
          const some = addresses.slice(next, (next += ORIGINS_MAX));
          try {
            const { origins } = await getJson<OriginsResponse>(`/api/origins?of=${some.join(",")}`, stop.signal);
            if (stop.signal.aborted) return;
            setRead((prev) => ({ origins: { ...prev.origins, ...origins }, at: Date.now() / 1000 }));
          } catch {
            // These wallets stay unread. The next question is about others.
            if (stop.signal.aborted) return;
          }
        }
      };
      await Promise.all(Array.from({ length: LANES }, lane));
      if (stop.signal.aborted) return;
      if (list) setFinished(round);
    })();
    return () => stop.abort();
  }, [round]);

  const block = launch.launch?.block ?? null;
  const check = useMemo(() => (conc ? checkHolders(wallets, read.origins, block, read.at) : null), [conc, wallets, read, block]);
  return {
    check,
    wallets,
    reading: wallets.length > 0 && finished !== round,
    retry: () => setAttempt((n) => n + 1),
  };
}
