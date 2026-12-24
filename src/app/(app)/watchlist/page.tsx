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

      <section aria-labelledby="kept-title" className={styles.section}>
        <h2 id="kept-title" className={styles.title}>
          Where this list is kept
        </h2>
        <div className={styles.prose}>
          <p>
            <strong>In this browser&apos;s local storage, under the key <code>agate.watchlist</code>.</strong> Agate has no accounts. The list is not sent to a server, so it does not follow you to another browser or device, and
            clearing your browser data removes it.
          </p>
          <p>
            Opening this page asks Agate&apos;s server to read each watched address once from Solana. Like any web request, that request carries your IP address. <Link href="/legal/privacy">The privacy page</Link> says what
            is kept.
          </p>
          <p>
            <Link href="/legal/storage">See and clear everything Agate stores in this browser</Link>.
          </p>
        </div>
      </section>
    </div>
  );
}
