import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/Sheet.module.css";
import { WatchList } from "@/components/watch/WatchList";

export const metadata: Metadata = {
  title: "Watchlist",
  description: "Addresses you chose to watch on Agate. The list is kept in this browser's local storage. Agate has no accounts and never receives it.",
};

export default function Page() {
  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <h1 className="t-section">Watchlist</h1>
        <p className="t-lead">Addresses you chose to watch. The list is kept in this browser and nowhere else.</p>
      </header>

      <WatchList />

      <p className={styles.actions}>
        <Link className="link" href="/legal/storage">
          See and clear everything Agate stores in this browser
        </Link>
      </p>
    </div>
  );
}
