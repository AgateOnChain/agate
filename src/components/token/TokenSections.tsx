"use client";

import type { TokenResponse } from "@/app/api/token/[mint]/route";
import sheet from "@/components/Sheet.module.css";
import { TokenHolders } from "./TokenHolders";
import { TokenRules } from "./TokenRules";
import styles from "./Token.module.css";

/** The two readings every token gets: what its mint allows, and who holds the largest accounts. */
export function TokenSections({ token, large }: { token: TokenResponse; large?: boolean }) {
  const title = large ? styles.titleLarge : `${sheet.title} ${sheet.bare}`;
  return (
    <>
      <section className={styles.block} aria-labelledby="rules-title">
        <h2 id="rules-title" className={title}>
          What the mint allows
        </h2>
        <p className={styles.intro}>
          Read from the mint account. Agate lists what each rule allows and who holds it, and gives no score. Whether a power matters depends on the token: a regulated stablecoin keeps several of them on purpose.
        </p>
        <div className={styles.ruled}>
          <TokenRules rules={token.mint.rules} labels={token.labels} />
        </div>
      </section>

      <section className={styles.block} aria-labelledby="holders-title">
        <h2 id="holders-title" className={title}>
          Largest accounts
        </h2>
        <div className={styles.ruled}>
          <TokenHolders token={token} />
        </div>
      </section>
    </>
  );
}
