"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { GEdge } from "@/lib/graph/model";
import { formatCompact, formatUnits, shortAddress, timeAgo, utcStamp } from "@/lib/solana/format";
import { Address } from "../Address";
import { IconExternal } from "../icons";
import { assetSymbol, solscanTx } from "./naming";
import type { Meta } from "./useRoots";
import styles from "./RootsExplorer.module.css";

/** Parts of the details panel that the wallet network and the token map share. */

/** One end of a line: what it is called, and its address when it has one. */
export interface End {
  title: string;
  address: string | null;
}

export function PanelHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className={styles.panelHead}>
      <h2 className={styles.panelTitle}>{title}</h2>
      <button type="button" className={styles.textButton} onClick={onClose}>
        Close
      </button>
    </div>
  );
}

export function AssetTotals({ edge, meta, tone }: { edge: GEdge | undefined; meta: Meta; tone: "pos" | "neg" }) {
  if (!edge) return <p className="t-label">None in the loaded history.</p>;
  return (
    <ul className={styles.totals}>
      {[...edge.assets.entries()].map(([asset, t]) => (
        <li key={asset}>
          <span className={`num ${styles[tone]}`}>{formatCompact(t.amount, t.decimals)}</span>
          <span>{assetSymbol(asset, meta)}</span>
          <span className="t-label num">
            {t.count} {t.count === 1 ? "transfer" : "transfers"}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The transfers along one line. `from` and `to` name its two ends. */
export function EdgePanel({ edge, from, to, meta, onClose }: { edge: GEdge; from: End | null; to: End | null; meta: Meta; onClose: () => void }) {
  const [shown, setShown] = useState(12);
  const rows = useMemo(() => [...edge.movements].sort((a, b) => b.slot - a.slot), [edge]);
  return (
    <div className={styles.panelBody}>
      <PanelHead title="Connection" onClose={onClose} />
      <dl className={styles.pair}>
        <div>
          <dt>Source</dt>
          <dd>
            {from ? from.title : "Unknown"}
            {from?.address && <Address value={from.address} />}
          </dd>
        </div>
        <div>
          <dt>Destination</dt>
          <dd>
            {to ? to.title : "Unknown"}
            {to?.address && <Address value={to.address} />}
          </dd>
        </div>
        <div>
          <dt>Observed</dt>
          <dd className="num">
            {edge.txs.size} {edge.txs.size === 1 ? "transaction" : "transactions"}, {utcStamp(edge.first)}
            {edge.last !== edge.first ? ` to ${utcStamp(edge.last)}` : ""}
          </dd>
        </div>
      </dl>
      <div className={styles.block}>
        <h3>Totals</h3>
        <AssetTotals edge={edge} meta={meta} tone="neg" />
      </div>
      <div className={styles.block}>
        <h3>Transfers</h3>
        <ul className={`rows ${styles.movements}`}>
          {rows.slice(0, shown).map((m, i) => (
            <li key={`${m.sig}${m.ix}${i}`}>
              <div className={styles.movementTop}>
                <span className="num">
                  {formatUnits(m.amount, m.decimals, { maxFraction: 6 })} {assetSymbol(m.asset, meta)}
                </span>
                <time className="t-label num" dateTime={m.blockTime ? new Date(m.blockTime * 1000).toISOString() : undefined} title={utcStamp(m.blockTime)}>
                  {timeAgo(m.blockTime)}
                </time>
              </div>
              <div className={styles.movementMeta}>
                <span className="chip">{m.basis === "instruction" ? (m.kind === "burn" ? "Burn instruction" : m.kind === "mint" ? "Mint instruction" : "Transfer instruction") : "Balance change"}</span>
                <span className="t-label">{meta.labels[m.program]?.name ?? shortAddress(m.program)}</span>
                <Link className="link exact" href={`/tx/${m.sig}`}>
                  {shortAddress(m.sig, 5, 5)}
                </Link>
                <a href={solscanTx(m.sig)} target="_blank" rel="noreferrer" aria-label="Open this transaction on Solscan" className={styles.iconLink}>
                  <IconExternal size={13} />
                </a>
              </div>
            </li>
          ))}
        </ul>
        {rows.length > shown && (
          <button type="button" className="btn btn-quiet btn-small" onClick={() => setShown((n) => n + 24)}>
            Show more ({rows.length - shown} left)
          </button>
        )}
      </div>
      <p className="t-label">All transfers listed here are from finalized, successful transactions.</p>
    </div>
  );
}
