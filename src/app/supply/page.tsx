import type { Metadata } from "next";
import Link from "next/link";
import styles from "@/components/Sheet.module.css";
import { SupplyCalculator } from "@/components/supply/SupplyCalculator";

export const metadata: Metadata = {
  title: "Supply calculator",
  description: "Burned, locked and held by a treasury are three different things. Enter a supply and see what each one does to the numbers, with the denominator named for every share.",
};

const WORDS: { term: string; text: string }[] = [
  { term: "Burned", text: "Destroyed for good. The total supply a mint reports goes down by exactly this amount." },
  { term: "Locked", text: "Still exists and still counts toward the total supply. It cannot move while the lock holds, and a lock can end." },
  { term: "Kept by a treasury", text: "Exists, counts toward the total supply, and can be moved or sold whenever the treasury decides." },
  { term: "Held by everyone else", text: "The total supply without what is locked and without what the treasury kept." },
];

export default function Page() {
  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <h1 className="t-section">Supply calculator</h1>
        <p className="t-lead">Burned, locked and held by a treasury are three different things. Enter a supply and see what each one does to the numbers.</p>
      </header>

      <SupplyCalculator />

      <section aria-labelledby="words-title" className={styles.section}>
        <h2 id="words-title" className={styles.title}>
          What each word means
        </h2>
        <dl className={styles.shows}>
          {WORDS.map((w) => (
            <div key={w.term}>
              <dt>{w.term}</dt>
              <dd>{w.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="limits-title" className={styles.section}>
        <h2 id="limits-title" className={styles.title}>
          What a supply figure cannot tell you
        </h2>
        <div className={styles.prose}>
          <p>
            <strong>A smaller supply is not a higher price.</strong> Burning and locking change how many tokens exist or can move. What a token trades for depends on who wants to buy and sell it, and nothing on this page
            predicts that.
          </p>
          <p>
            <strong>A share means nothing without its denominator.</strong> The same burn is one share of the supply at creation and another share of what was bought back. Every percentage on this page says what it is a
            percentage of.
          </p>
          <p>
            For a real token the numbers come from the chain, not from a form. <Link href="/projects">Open a listed project</Link> to see its supply read from the mint.
          </p>
        </div>
      </section>
    </div>
  );
}
