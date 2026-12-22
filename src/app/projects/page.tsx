import type { Metadata } from "next";
import { ProjectRows } from "@/components/projects/ProjectRows";
import styles from "@/components/Sheet.module.css";

export const metadata: Metadata = {
  title: "Projects",
  description: "Tokens Agate lists by name. Each mint is checked on chain, and each wallet shown is one the project has published itself. A listing is not an endorsement.",
};

const RULES: { term: string; text: string }[] = [
  { term: "The mint is checked", text: "Agate reads the mint from Solana and compares its on-chain name and symbol with what the project shows. The date of the check is on every project page." },
  { term: "Wallets come from the project", text: "A wallet is listed only when the project has published it, and its role is quoted with the source. Agate reads what the wallet did and does not vouch for the role." },
  { term: "No ratings", text: "Agate gives no scores, no warnings about people and no investment view. It shows what was stated and what was observed, side by side." },
];

export default function Page() {
  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <h1 className="t-section">Projects</h1>
        <p className="t-lead">Tokens Agate lists by name. Each mint is checked on chain, and each wallet shown is one the project has published itself.</p>
      </header>

      <ProjectRows />

      <section aria-labelledby="rules-title" className={styles.section}>
        <h2 id="rules-title" className={styles.title}>
          What a listing means
        </h2>
        <dl className={`${styles.shows} ${styles.three}`}>
          {RULES.map((r) => (
            <div key={r.term}>
              <dt>{r.term}</dt>
              <dd>{r.text}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.note}>A listing is not an endorsement. Agate is not a partner of any project shown, and any address can be explored whether it is listed or not.</p>
      </section>
    </div>
  );
}
