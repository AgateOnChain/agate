import type { Metadata } from "next";
import Link from "next/link";
import { TrendingRows } from "@/components/projects/TrendingRows";
import { RecentList } from "@/components/roots/RecentList";
import { SearchBox } from "@/components/SearchBox";
import styles from "@/components/Sheet.module.css";

export const metadata: Metadata = {
  title: "Roots explorer",
  description: "Paste a Solana wallet, token mint or transaction signature. Agate reads its transactions and draws the addresses it exchanged value with, with the evidence for every line.",
};

const GETS: { term: string; text: string }[] = [
  { term: "A network and a list", text: "Every address that exchanged value with yours, drawn as roots and listed as rows. Both show the same thing." },
  { term: "The evidence for every line", text: "Amounts for each asset, the number of transfers and the signatures behind them. Nothing is estimated." },
  { term: "One step further", text: "Follow the outgoing transfers of any address or view its incoming ones. What is already on screen stays where it is." },
  { term: "What it does not say", text: "Who controls an address. A transfer shows that value moved, never that two addresses belong together." },
];

export default function Page() {
  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <h1 className="t-section">Roots explorer</h1>
        <p className="t-lead">Paste a wallet, a token mint or a transaction signature. Agate reads its transactions and draws the addresses it exchanged value with.</p>
      </header>

      <div className={styles.search}>
        <SearchBox variant="page" />
      </div>

      <RecentList />

      <section aria-labelledby="trending-title" className={styles.section}>
        <h2 id="trending-title" className={`${styles.title} ${styles.bare}`}>
          Or open what is trading this hour
        </h2>
        <TrendingRows limit={5} />
        <p className={styles.actions}>
          <Link className="btn btn-line" href="/projects">
            See all ten
          </Link>
        </p>
      </section>

      <section aria-labelledby="gets-title" className={styles.section}>
        <h2 id="gets-title" className={styles.title}>
          What you get
        </h2>
        <dl className={styles.shows}>
          {GETS.map((g) => (
            <div key={g.term}>
              <dt>{g.term}</dt>
              <dd>{g.text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
