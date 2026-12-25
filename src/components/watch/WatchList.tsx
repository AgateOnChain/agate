"use client";

import Link from "@/components/Link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AccountResponse } from "@/partner/routes/account";
import { Address } from "@/components/Address";
import { ConfirmButton } from "@/components/ConfirmButton";
import sheet from "@/components/Sheet.module.css";
import { getJson } from "@/lib/client/api";
import { clearWatchlist, getWatchlist, onStorage, removeWatch, STORAGE_LIMITS, type SavedItem } from "@/lib/client/storage";
import { kindLabel } from "@/lib/graph/model";
import { rootsHref } from "@/lib/look";
import { documentedWallet, projectByMint } from "@/lib/registry/projects";
import { formatUnits } from "@/lib/solana/format";
import { SOL_DECIMALS } from "@/lib/solana/types";
import styles from "./WatchList.module.css";

/*
 * The addresses someone chose to watch, kept in this browser's local storage and
 * nowhere else. Each row reads the address once from Solana when the page opens,
 * one after the other, so a long list does not flood the provider.
 */

const EMPTY: SavedItem[] = [];
let cache: { raw: string; list: SavedItem[] } = { raw: "", list: EMPTY };
function snapshot(): SavedItem[] {
  const list = getWatchlist();
  const raw = JSON.stringify(list);
  if (raw !== cache.raw) cache = { raw, list };
  return cache.list;
}
const noop = () => () => {};

type Read = { kind: AccountResponse["account"]["kind"]; lamports: string; name?: string } | "failed";

export function WatchList() {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const list = useSyncExternalStore(onStorage, snapshot, () => EMPTY);
  const [read, setRead] = useState<Record<string, Read>>({});
  const empty = useRef<HTMLParagraphElement>(null);
  const cleared = useRef(false);
  const ids = list.map((x) => x.id).join(",");

  useEffect(() => {
    if (!ids) return;
    const stop = new AbortController();
    (async () => {
      for (const id of ids.split(",")) {
        try {
          const a = await getJson<AccountResponse>(`/api/account/${id}`, stop.signal);
          setRead((prev) => ({ ...prev, [id]: { kind: a.account.kind, lamports: a.account.lamports, name: a.labels[id]?.name } }));
        } catch (err) {
          if ((err as Error).name === "AbortError") return;
          setRead((prev) => ({ ...prev, [id]: "failed" }));
        }
      }
    })();
    return () => stop.abort();
  }, [ids]);

  // After "Remove all" the list and its buttons are gone. The empty state takes the focus.
  useEffect(() => {
    if (ids || !cleared.current) return;
    cleared.current = false;
    empty.current?.focus();
  }, [ids]);

  if (!ready) return <div className={styles.wait} />;

  if (!list.length) {
    return (
      <div className={styles.empty}>
        <p ref={empty} tabIndex={-1} className="t-product">
          Nothing watched yet.
        </p>
        <p className="t-lead">Open any address in the Roots explorer and choose Watch. It then appears here, in this browser only.</p>
        <p className={sheet.actions}>
          <Link className="btn btn-primary" href="/roots">
            Explore a wallet
          </Link>
        </p>
      </div>
    );
  }

  return (
    <>
      <ul className={styles.rows}>
        {list.map((item) => {
          const r = read[item.id];
          const project = projectByMint(item.id);
          const doc = documentedWallet(item.id);
          const known = project ? `${project.name} token` : doc ? `${doc.project.name} ${doc.wallet.role.toLowerCase()}` : undefined;
          const name = item.label ?? known ?? (r && r !== "failed" ? r.name : undefined);
          return (
            <li key={item.id}>
              <div className={styles.who}>
                {name && (
                  <Link href={rootsHref(item.id)} className={styles.name}>
                    {name}
                  </Link>
                )}
                <Address value={item.id} head={name ? 6 : 8} tail={name ? 6 : 8} />
              </div>
              <p className={styles.kind}>{!r ? "Reading" : r === "failed" ? "Could not be read" : kindLabel(r.kind)}</p>
              <p className={`num ${styles.balance}`}>
                {r && r !== "failed" ? (
                  <>
                    {formatUnits(r.lamports, SOL_DECIMALS, { maxFraction: 4 })} <small>SOL</small>
                  </>
                ) : (
                  ""
                )}
              </p>
              <p className={styles.acts}>
                <Link className="btn btn-line btn-small" href={rootsHref(item.id)}>
                  Open
                </Link>
                <button type="button" className="btn btn-quiet btn-small" onClick={() => removeWatch(item.id)} aria-label={`Stop watching ${name ?? item.id}`}>
                  Remove
                </button>
              </p>
            </li>
          );
        })}
      </ul>
      <p className={styles.foot}>
        <span>
          {list.length} of {STORAGE_LIMITS.watchlist} addresses. SOL balances are read once when this page opens.
        </span>
        <span className={styles.confirm}>
          <ConfirmButton
            label="Remove all"
            confirmLabel={`Yes, remove all ${list.length}`}
            onConfirm={() => {
              cleared.current = true;
              clearWatchlist();
            }}
          />
        </span>
      </p>
    </>
  );
}
