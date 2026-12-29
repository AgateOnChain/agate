"use client";

import { useState } from "react";
import sheet from "@/components/Sheet.module.css";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import { isReal } from "@/lib/registry/real";
import styles from "./RealCheck.module.css";

const symbol = AGATE_TOKEN.symbol;

/** Paste an address and read whether it is Agate's own. It is compared on this page and sent nowhere. */
export function RealCheck() {
  const [value, setValue] = useState("");
  const answer = isReal(value);
  return (
    <section id="real" aria-labelledby="real-title" className={`${sheet.section} ${styles.section}`}>
      <h2 id="real-title" className={sheet.title}>
        Is this the real ${symbol}?
      </h2>
      <div className={styles.card} data-is={answer?.is}>
        <label htmlFor="real-address">Paste a contract address or a link to a token</label>
        <input id="real-address" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Address or link" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} aria-describedby="real-answer" />
        <p id="real-answer" role="status">
          {answer ? (
            <>
              <strong>{answer.title}</strong> {answer.text}
            </>
          ) : (
            "What you paste stays in your browser."
          )}
        </p>
      </div>
    </section>
  );
}
