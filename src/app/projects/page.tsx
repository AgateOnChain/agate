import type { Metadata } from "next";
import { ProjectRows } from "@/components/projects/ProjectRows";
import { TrendingRows } from "@/components/projects/TrendingRows";
import styles from "@/components/Sheet.module.css";
import own from "./page.module.css";

export const metadata: Metadata = {
  title: "Projects",
  description: "The ten tokens trading hottest on Solana in the last hour, and the projects Agate lists by name. Neither list is an endorsement.",
};

const RULES: { term: string; text: string }[] = [
  {
    term: "Trending is market data",
    text: "The ranking and its figures come from GeckoTerminal and change through the hour. Agate reads none of them from the chain and repeats them with their source and time.",
  },
  { term: "The mint is checked", text: "For a listed project, Agate reads the mint from Solana and compares its on-chain name and symbol with what the project shows. The date of the check is on every project page." },
  { term: "Wallets come from the project", text: "A wallet is listed only when the project has published it, and its role is quoted with the source. Agate reads what the wallet did and does not vouch for the role." },
  { term: "No ratings", text: "Agate gives no scores, no warnings about people and no investment view. It shows what was stated and what was observed, side by side." },
];

export default function Page() {
  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <h1 className="t-section">Projects</h1>
        <p className="t-lead">The ten tokens trading hottest on Solana in the last hour, then the projects Agate lists by name. Open any of them to see its network.</p>
      </header>

      <section aria-labelledby="trending-title">
        <h2 id="trending-title" className={own.listTitle}>
          Trending in the last hour
        </h2>
        <TrendingRows />
      </section>

      <section aria-labelledby="listed-title" className={own.second}>
        <h2 id="listed-title" className={own.listTitle}>
          Listed by name
        </h2>
        <ProjectRows />
      </section>

      <section aria-labelledby="rules-title" className={styles.section}>
        <h2 id="rules-title" className={styles.title}>
          What the two lists mean
        </h2>
        <dl className={styles.shows}>
          {RULES.map((r) => (
            <div key={r.term}>
              <dt>{r.term}</dt>
              <dd>{r.text}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.note}>Neither list is an endorsement. Agate is not a partner of any project shown, and any address can be explored whether it is listed or not.</p>
      </section>
    </div>
  );
}
