"use client";

import Link from "@/components/Link";
import { useSyncExternalStore } from "react";
import styles from "@/components/Sheet.module.css";
import { clearRecent, getRecent, onStorage, type SavedItem } from "@/lib/client/storage";
import { lookHref } from "@/lib/look";
import { shortAddress } from "@/lib/solana/format";

const EMPTY: SavedItem[] = [];
let cache: { raw: string; list: SavedItem[] } = { raw: "", list: EMPTY };
function snapshot(): SavedItem[] {
  const list = getRecent();
  const raw = JSON.stringify(list);
  if (raw !== cache.raw) cache = { raw, list };
  return cache.list;
}

/** What was opened last in this browser. It is read from local storage and shown nowhere else. */
export function RecentList() {
  const recent = useSyncExternalStore(onStorage, snapshot, () => EMPTY);
  if (!recent.length) return null;
  return (
    <section aria-labelledby="recent-title" className={styles.section}>
      <h2 id="recent-title" className={styles.title}>
        Opened recently in this browser
      </h2>
      <ul className={styles.links}>
        {recent.map((r) => (
          <li key={r.id}>
            <Link href={lookHref(r.id, r.kind)}>
              <strong className={r.label ? undefined : "exact"}>{r.label ?? shortAddress(r.id, 6, 6)}</strong>
              <span>{r.kind === "signature" ? "Transaction" : "Address"}</span>
              <small className="exact">{shortAddress(r.id, 6, 6)}</small>
            </Link>
          </li>
        ))}
      </ul>
      <p className={styles.actions}>
        <button type="button" className="btn btn-quiet btn-small" onClick={clearRecent}>
          Clear this list
        </button>
      </p>
    </section>
  );
}
