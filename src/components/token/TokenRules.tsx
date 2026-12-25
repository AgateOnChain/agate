import Link from "@/components/Link";
import { rootsHref } from "@/lib/look";
import { shortAddress } from "@/lib/solana/format";
import type { KnownLabel, MintRule } from "@/lib/solana/types";
import styles from "./Token.module.css";

const STATE: Record<MintRule["state"], string> = {
  open: "This power exists",
  closed: "This power does not exist",
  note: "A property of the token",
};

/** Rules whose answer is a list of extension names as the mint stores them. */
const NAMES = new Set(["structural", "unknown"]);

/**
 * What a token's mint allows, one rule per row. The list states each power and
 * who holds it. It draws no conclusion: whether a power is a problem depends on
 * the token, and Agate does not decide that.
 */
export function TokenRules({ rules, labels = {} }: { rules: MintRule[]; labels?: Record<string, KnownLabel> }) {
  return (
    <ul className={styles.rules}>
      {rules.map((rule) => (
        <li key={rule.key} data-state={rule.state}>
          <div className={styles.ruleHead}>
            <span className={styles.mark} role="img" aria-label={STATE[rule.state]} />
            <h3>{rule.title}</h3>
          </div>
          {NAMES.has(rule.key) ? (
            // Extension names are identifiers: one per line, in the type used for addresses, never broken mid-word.
            <p className={`${styles.answer} ${styles.names}`}>
              {rule.answer.split(", ").map((name) => (
                <span key={name} className="exact">
                  {name}
                </span>
              ))}
            </p>
          ) : (
            <p className={styles.answer}>{rule.answer}</p>
          )}
          <div className={styles.ruleBody}>
            <p>{rule.text}</p>
            {rule.holders.length > 0 && (
              <dl>
                {rule.holders.map((h) => (
                  <div key={h.role}>
                    <dt>{h.role}</dt>
                    <dd>
                      <Link href={rootsHref(h.address)} className="link">
                        {labels[h.address]?.name ?? <span className="exact">{shortAddress(h.address, 6, 6)}</span>}
                      </Link>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
