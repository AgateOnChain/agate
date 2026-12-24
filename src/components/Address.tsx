"use client";

import { useEffect, useRef, useState } from "react";
import { shortAddress } from "@/lib/solana/format";
import { IconCheck, IconCopy } from "./icons";
import styles from "./Address.module.css";

interface Props {
  value: string;
  /** Show the whole value instead of the shortened form. */
  full?: boolean;
  head?: number;
  tail?: number;
  /** What is being copied, for the accessible name: "address" or "signature". */
  noun?: string;
}

/** An address or signature that can be copied, with visible confirmation. */
export function Address({ value, full, head = 4, tail = 4, noun = "address" }: Props) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access can be blocked. The value stays selectable.
    }
  };

  return (
    <span className={styles.address}>
      <span className={`exact ${full ? styles.full : ""}`} title={full ? undefined : value}>
        {full ? value : shortAddress(value, head, tail)}
      </span>
      <button type="button" onClick={copy} className={copied ? styles.copied : undefined} aria-label={copied ? `Copied ${noun}` : `Copy ${noun}`}>
        <span className={styles.icons} aria-hidden="true">
          <IconCopy size={14} />
          <IconCheck size={14} />
        </span>
      </button>
      <span className="visually-hidden" role="status">
        {copied ? "Copied" : ""}
      </span>
    </span>
  );
}
