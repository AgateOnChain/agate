"use client";

import sheet from "@/components/Sheet.module.css";
import { TokenSections } from "./TokenSections";
import { useToken } from "./useToken";
import styles from "./Token.module.css";

/** The token reading inside the Roots explorer, shown when the address is a mint. */
export function TokenPanel({ mint }: { mint: string }) {
  const { token, error, retry } = useToken(mint);

  if (error && !token) {
    return (
      <div className={`page ${styles.panel}`}>
        <div className={sheet.notice} role="alert">
          <p>
            <strong>The token&apos;s rules could not be read.</strong> {error}
          </p>
          <p className={sheet.actions}>
            <button type="button" className="btn btn-line btn-small" onClick={retry}>
              Try again
            </button>
          </p>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className={`page ${styles.panel}`}>
        <p className={styles.reading} role="status">
          Reading the mint from Solana.
        </p>
      </div>
    );
  }

  return (
    <div className={`page ${styles.panel}`}>
      <TokenSections token={token} large />
    </div>
  );
}
