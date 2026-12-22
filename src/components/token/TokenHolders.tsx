"use client";

import Link from "next/link";
import { useState } from "react";
import type { TokenResponse } from "@/app/api/token/[mint]/route";
import sheet from "@/components/Sheet.module.css";
import { documentedWallet } from "@/lib/registry/projects";
import { formatUnits, shortAddress } from "@/lib/solana/format";
import { concentration } from "@/lib/token/holders";
import styles from "./Token.module.css";

const pct = (v: string | null) => (v === null ? "n/a" : `${v.replace(/\.?0+$/, "") || "0"}%`);

/** The largest accounts of a token, merged per owner, each as a share of the total supply. */
export function TokenHolders({ token }: { token: TokenResponse }) {
  const [all, setAll] = useState(false);

  if (!token.holders) {
    return (
      <div className={styles.unread}>
        <div className={sheet.notice}>
          <p>
            <strong>The largest accounts could not be read.</strong> {token.holdersError?.message ?? "The provider did not return them."}
          </p>
        </div>
      </div>
    );
  }

  const supply = BigInt(token.mint.supply);
  const c = concentration(token.holders, supply, token.owners);
  const largest = c.groups[0]?.amount ?? BigInt(0);
  const rows = all ? c.groups : c.groups.slice(0, 10);
  const width = (amount: bigint) => (largest > BigInt(0) ? `${Math.max(0.5, Number((amount * BigInt(10000)) / largest) / 100)}%` : "0%");

  return (
    <div className={styles.holders}>
      <dl className={styles.shares}>
        <div>
          <dt>Largest owner</dt>
          <dd className="num">{pct(c.top1)}</dd>
        </div>
        <div>
          <dt>5 largest owners</dt>
          <dd className="num">{pct(c.top5)}</dd>
        </div>
        <div>
          <dt>10 largest owners</dt>
          <dd className="num">{pct(c.top10)}</dd>
        </div>
        <div>
          <dt>In program-held accounts</dt>
          <dd className={`num ${styles.heldText}`}>{pct(c.programHeld)}</dd>
        </div>
      </dl>
      <p className={styles.basis}>
        Shares of the total supply, from the {token.holders.length} largest token accounts a node reports, merged per owner. An account held by a program, such as a pool or a vault, usually holds tokens for many people.
      </p>

      <ol className={styles.owners}>
        {rows.map((g, i) => {
          const doc = g.owner ? documentedWallet(g.owner) : undefined;
          const name = (g.owner ? token.labels[g.owner]?.name : undefined) ?? (doc ? `${doc.project.name} ${doc.wallet.role.toLowerCase()}` : undefined);
          const program = g.owner ? token.owners[g.owner]?.ownerProgram : null;
          const programName = program ? token.labels[program]?.name : undefined;
          const target = g.owner ?? g.accounts[0];
          return (
            <li key={target}>
              <span className={`num ${styles.rank}`}>{i + 1}</span>
              <span className={styles.owner}>
                <Link href={`/roots/${target}`} className={styles.ownerName}>
                  {name ?? <span className="mono">{shortAddress(target, 6, 6)}</span>}
                </Link>
                <small>
                  {g.owner === null ? "Owner not reported" : g.programHeld ? `Held by ${programName ?? "a program"}` : doc ? `Wallet, role stated by ${doc.project.name}` : "Wallet"}
                  {g.accounts.length > 1 ? `, ${g.accounts.length} accounts` : ""}
                </small>
              </span>
              <span className={`num ${styles.amount}`}>{formatUnits(g.amount, token.mint.decimals, { maxFraction: 2 })}</span>
              <span className={`num ${styles.share}`}>{pct(g.share)}</span>
              <span className={styles.meter} aria-hidden="true">
                <span data-held={g.programHeld || undefined} style={{ width: width(g.amount) }} />
              </span>
            </li>
          );
        })}
      </ol>
      {!all && c.groups.length > rows.length && (
        <p className={sheet.actions}>
          <button type="button" className="btn btn-quiet btn-small" onClick={() => setAll(true)}>
            Show all {c.groups.length}
          </button>
        </p>
      )}
    </div>
  );
}
