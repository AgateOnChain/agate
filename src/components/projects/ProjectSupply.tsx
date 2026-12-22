"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { AccountResponse } from "@/app/api/account/[address]/route";
import sheet from "@/components/Sheet.module.css";
import { TokenSections } from "@/components/token/TokenSections";
import { useToken } from "@/components/token/useToken";
import { getJson } from "@/lib/client/api";
import { formatUnits, percentOf, shortAddress } from "@/lib/solana/format";
import styles from "./ProjectSupply.module.css";

/*
 * The supply of a listed token, read when the page opens.
 *
 * Two figures, and the page says which one it is showing: the total supply as the
 * mint reports it, and that total without what the project's published wallets hold.
 * Which wallets those are is the project's statement. The balances are read from the chain.
 */

interface Props {
  mint: string;
  decimals: number;
  symbol: string;
  name: string;
  wallets: { address: string; role: string }[];
  /** Supply at creation in base units, and where that number comes from. */
  creation?: { amount: string; source: string };
}

type Held = Record<string, bigint | null>;

const ZERO = BigInt(0);
const pct = (v: string | null) => (v === null ? "" : `${v.replace(/\.?0+$/, "") || "0"}%`);
const clock = (ms: number) => new Date(ms).toISOString().slice(11, 19);

export function ProjectSupply({ mint, decimals, symbol, name, wallets, creation }: Props) {
  const { token, error, retry } = useToken(mint);
  const [held, setHeld] = useState<Held>({});
  const [view, setView] = useState<"total" | "adjusted">("total");

  useEffect(() => {
    const stop = new AbortController();
    (async () => {
      // One wallet after the other: a public endpoint answers a few requests at a time.
      for (const w of wallets) {
        let amount: bigint | null = null;
        try {
          const a = await getJson<AccountResponse>(`/api/account/${w.address}`, stop.signal);
          if (a.holdings) amount = a.holdings.filter((h) => h.mint === mint).reduce((sum, h) => sum + BigInt(h.amount), ZERO);
        } catch (err) {
          if ((err as Error).name === "AbortError") return;
        }
        setHeld((prev) => ({ ...prev, [w.address]: amount }));
      }
    })();
    return () => stop.abort();
  }, [mint, wallets]);

  if (error && !token) {
    return (
      <div className={sheet.notice} role="alert">
        <p>
          <strong>The supply could not be read.</strong> {error}
        </p>
        <p className={sheet.actions}>
          <button type="button" className="btn btn-line btn-small" onClick={retry}>
            Try again
          </button>
        </p>
      </div>
    );
  }

  if (!token) {
    return (
      <p className={styles.reading} role="status">
        Reading the mint from Solana.
      </p>
    );
  }

  const total = BigInt(token.mint.supply);
  const units = (v: bigint) => formatUnits(v, decimals);
  const read = wallets.filter((w) => w.address in held);
  const known = read.filter((w) => held[w.address] !== null);
  const pending = wallets.length - read.length;
  const missing = read.length - known.length;
  const heldSum = known.reduce((sum, w) => sum + (held[w.address] ?? ZERO), ZERO);
  const adjusted = total - heldSum;
  const created = creation ? BigInt(creation.amount) : null;
  const gone = created !== null ? created - total : null;
  const showing = view === "adjusted" && wallets.length ? adjusted : total;

  return (
    <div className={styles.supply}>
      <div className={styles.figure}>
        {wallets.length > 0 && (
          <div className={styles.segment} role="group" aria-label="Which supply to show">
            <button type="button" aria-pressed={view === "total"} onClick={() => setView("total")}>
              Total supply
            </button>
            <button type="button" aria-pressed={view === "adjusted"} onClick={() => setView("adjusted")}>
              Without published wallets
            </button>
          </div>
        )}
        <p className={styles.big} aria-live="polite">
          <span className="num">{units(showing)}</span> <small>{symbol}</small>
        </p>
        <p className={styles.caption}>
          {view === "adjusted" && wallets.length
            ? `The total supply less what the ${wallets.length} wallets published by ${name} hold. Which wallets count is the project's statement. Their balances are read from the chain.${pending ? " Still reading " + pending + " of them." : ""}${missing ? " " + missing + " could not be read and are left in." : ""}`
            : `What the mint reports. Read at ${clock(token.fetchedAt)} UTC.`}
        </p>
      </div>

      <dl className={sheet.facts}>
        <div>
          <dt>Total supply</dt>
          <dd className="num">{units(total)}</dd>
          <dd className={sheet.from}>
            <span className="chip chip-in">On-chain</span>
            Read from the mint account.
          </dd>
        </div>
        {wallets.map((w) => {
          const amount = held[w.address];
          return (
            <div key={w.address}>
              <dt>Held by the {w.role.toLowerCase()}</dt>
              <dd className="num">
                {!(w.address in held) ? "Reading" : amount === null || amount === undefined ? "Not available" : `${units(amount)}${total > ZERO ? `, ${pct(percentOf(amount, total, 4))} of the total supply` : ""}`}
              </dd>
              <dd className={sheet.from}>
                <span className="chip chip-in">On-chain</span>
                <span>
                  Balance of{" "}
                  <Link href={`/roots/${w.address}`} className="link mono">
                    {shortAddress(w.address)}
                  </Link>
                  . Its role is stated by {name}.
                </span>
              </dd>
            </div>
          );
        })}
        {wallets.length > 0 && (
          <div>
            <dt>Without published wallets</dt>
            <dd className="num">
              {pending ? "Reading" : `${units(adjusted)}${total > ZERO ? `, ${pct(percentOf(adjusted, total, 4))} of the total supply` : ""}`}
            </dd>
            <dd className={sheet.from}>
              <span className="chip">Derived</span>
              Total supply less the balances above.
            </dd>
          </div>
        )}
        {created !== null && gone !== null && (
          <>
            <div>
              <dt>Supply at creation</dt>
              <dd className="num">{units(created)}</dd>
              <dd className={sheet.from}>
                <span className="chip">Stated</span>
                {creation!.source}
              </dd>
            </div>
            <div>
              <dt>{gone >= ZERO ? "Burned since creation" : "Minted since creation"}</dt>
              <dd className={`num ${gone > ZERO ? styles.burn : ""}`}>
                {units(gone >= ZERO ? gone : -gone)}
                {created > ZERO ? `, ${pct(percentOf(gone >= ZERO ? gone : -gone, created, 4))} of the supply at creation` : ""}
              </dd>
              <dd className={sheet.from}>
                <span className="chip">Derived</span>
                Supply at creation less the total supply now.
              </dd>
            </div>
          </>
        )}
      </dl>
      <TokenSections token={token} />
    </div>
  );
}
