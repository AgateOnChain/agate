import type { Metadata } from "next";
import Link from "next/link";
import { LaunchFacts, PlannedFlow } from "@/components/treasury/OwnTreasury";
import { TreasuryDashboard } from "@/components/treasury/TreasuryDashboard";
import { AGATE_TOKEN, ownProject } from "@/lib/registry/agate";
import styles from "@/components/Sheet.module.css";

// Agate's own token. Until it exists this page says so and shows no figures. Once `launch` is filled in
// in the registry, the same address renders the live reading of Agate's published wallets.
const own = ownProject();
const symbol = AGATE_TOKEN.symbol;

export const metadata: Metadata = {
  title: "Treasury",
  description: own
    ? `Every fee claim, where it was sent and every burn of ${symbol}, read from the wallets Agate has published. Stated policy next to observed transfers.`
    : `Agate's own treasury. ${symbol} has not launched: when it has, this page lists every fee claim, where it was sent and every burn, each with its transaction.`,
};

const SHOWS: { term: string; text: string }[] = [
  { term: "Claims and their split", text: "Every claim of creator fees, and where it was sent in the same transaction, wallet by wallet." },
  { term: "Buybacks and burns", text: `Every burn with what was bought and spent in the same transaction, and what is left of the ${symbol} supply.` },
  { term: "Stated next to observed", text: "The split Agate has published, beside the numbers from the chain. Where the two differ, the page shows both." },
  { term: "What it leaves out", text: "Agate only reads. This page does not trade, run a bot, move funds or ask for a signature." },
];

const CHECKS: { term: string; text: string }[] = [
  {
    term: "Compare the address",
    text: `At launch the mint address is published on this page. Compare every character with what your wallet shows before you buy or send ${symbol}.`,
  },
  { term: "Open any figure", text: "Each claim and each burn leads to its transaction, here and on Solscan. Nothing is shown that you cannot look up." },
  { term: "Read the wallets yourself", text: "Each published wallet opens in the Roots explorer, where its transfers can be followed without relying on this page." },
];

export default function Page() {
  if (own) return <TreasuryDashboard project={own} />;

  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <div>
          <p className={styles.kind}>
            <span className="chip">Not launched</span>
            <span className="chip">Read-only</span>
          </p>
          <h1 className="t-section">Agate treasury</h1>
        </div>
        <p className="t-lead">
          ${symbol} does not exist yet. When it does, this page lists every fee claim, where it was sent and every burn, each with its transaction, read from the wallets Agate publishes.
        </p>
      </header>

      <section aria-labelledby="route-title" className={styles.section}>
        <h2 id="route-title" className={styles.title}>
          The route creator fees will take
        </h2>
        <p className={styles.note}>The lines are dotted because nothing has moved yet. Once fees are claimed, each line stands for the same share of them, and the picture can be counted.</p>
        <div className={styles.flow}>
          <PlannedFlow />
        </div>
      </section>

      <section aria-labelledby="published-title" className={styles.section}>
        <h2 id="published-title" className={`${styles.title} ${styles.bare}`}>
          What is published so far
        </h2>
        <LaunchFacts />
      </section>

      <section aria-labelledby="shows-title" className={styles.section}>
        <h2 id="shows-title" className={styles.title}>
          What this page shows after launch
        </h2>
        <dl className={styles.shows}>
          {SHOWS.map((s) => (
            <div key={s.term}>
              <dt>{s.term}</dt>
              <dd>{s.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="check-title" className={styles.section}>
        <h2 id="check-title" className={styles.title}>
          How to check it yourself
        </h2>
        <dl className={`${styles.shows} ${styles.three}`}>
          {CHECKS.map((s) => (
            <div key={s.term}>
              <dt>{s.term}</dt>
              <dd>{s.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="meanwhile-title" className={`${styles.section} ${styles.meanwhile}`}>
        <div>
          <h2 id="meanwhile-title" className="t-product">
            The same reading works today.
          </h2>
          <p className="t-lead">For any listed project that publishes its wallets, Agate already sets the stated policy next to what the wallets did.</p>
        </div>
        <Link className="btn btn-line" href="/projects">
          Browse projects
        </Link>
      </section>
    </div>
  );
}
