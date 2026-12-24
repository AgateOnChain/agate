import type { Metadata } from "next";
import { TrendingRows } from "@/components/projects/TrendingRows";
import styles from "@/components/Sheet.module.css";
import own from "./page.module.css";

export const metadata: Metadata = {
  title: "Trending projects",
  description: "The ten tokens trading hottest on Solana in the last hour. Open one to see who holds it, who bought and who sold. The list is market data, not an endorsement.",
};

export default function Page() {
  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <h1 className="t-section">Trending projects</h1>
        <p className="t-lead">The ten tokens trading hottest on Solana in the last hour. Open one to see its wallets: who holds it, who just bought and who just sold.</p>
      </header>

      <TrendingRows />

      <p className={`${styles.note} ${own.note}`}>
        The ranking changes through the hour and is not an endorsement. Agate is not a partner of any project shown. Any other token opens the same way: paste its mint address into the search.
      </p>
    </div>
  );
}
