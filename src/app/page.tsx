import Link from "next/link";
import { Emblem } from "@/components/Emblem";
import { RootField } from "@/components/home/RootField";
import { RootFigure } from "@/components/home/RootFigure";
import { SupplyFigure } from "@/components/home/SupplyFigure";
import { ProjectRows } from "@/components/projects/ProjectRows";
import { SearchBox } from "@/components/SearchBox";
import { Strata } from "@/components/Strata";
import { LaunchFacts, PlannedFlow } from "@/components/treasury/OwnTreasury";
import { OWN_RECORDING } from "@/content/recorded";
import { ROOTS_ILLUSTRATION } from "@/lib/home/illustration";
import { readingFrom } from "@/lib/home/recorded";
import { supplyExample } from "@/lib/home/supply";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import styles from "./page.module.css";

/** The four kinds of statement on the site. Every figure on a page is one of the first three. */
const METHOD: { term: string; text: string }[] = [
  {
    term: "Read from the chain",
    text: "Transfers, burns, balances, account owners and total supply come from finalized Solana transactions. Every figure leads to the signature it came from.",
  },
  {
    term: "Derived by Agate",
    text: "Sums, shares and matches are computed from those transactions in whole base units, and the page says how each one is formed.",
  },
  {
    term: "Stated by the project",
    text: "Wallet roles and fee policies are quoted from the project with their source. Agate sets them next to what it observed and does not vouch for them.",
  },
  {
    term: "Not claimed",
    text: "Who controls an address. A transfer shows that value moved between two addresses, never that they belong to the same person.",
  },
];

export default function Home() {
  // Agate's own wallets, once its token exists. Until then the page explains with an illustration and shows no figures.
  const own = OWN_RECORDING ? readingFrom(OWN_RECORDING) : null;
  const supply = supplyExample();
  const symbol = AGATE_TOKEN.symbol;

  return (
    <>
      <section className={`night ${styles.hero}`}>
        <Strata shade={0.46} />
        <div className={`page ${styles.heroInner}`}>
          <div className={styles.heroText}>
            <h1 className="t-hero">
              Follow the roots.
              <br />
              <span className="quiet">See where value flows.</span>
            </h1>
            <p className={`t-lead ${styles.lead}`}>Explore wallet connections, trace token movements and verify treasury activity across Solana.</p>
            <div className={`paper ${styles.search}`}>
              <SearchBox variant="hero" />
            </div>
            <p className={styles.actions}>
              <Link className="btn btn-primary" href="/roots">
                Explore a wallet
              </Link>
              <Link className="btn btn-line" href="/projects">
                Discover projects
              </Link>
            </p>
          </div>
          <div className={styles.mark}>
            <Emblem size={300} animated />
          </div>
        </div>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="roots-title">
        <header className={styles.head}>
          <h2 id="roots-title" className="t-section">
            From one wallet
            <br />
            to the wider network.
          </h2>
          <div className={styles.headSide}>
            <p className="t-lead">
              Paste an address and Agate reads its transactions. Every root is a pair of addresses that exchanged value, with the amounts, the times and the signatures behind it.
            </p>
            <p className={styles.headActions}>
              <Link className="btn btn-primary" href="/roots">
                Explore a wallet
              </Link>
            </p>
          </div>
        </header>
        <RootFigure data={own?.roots ?? ROOTS_ILLUSTRATION} recorded={own?.recorded} />
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="treasury-title">
        <header className={styles.head}>
          <h2 id="treasury-title" className="t-section">
            See how Agate
            <br />
            uses its funds.
          </h2>
          <div className={styles.headSide}>
            <p className="t-lead">
              ${symbol} has not launched. When it has, every fee claim, where it was sent and every burn is listed with its transaction, read from the wallets Agate publishes.
            </p>
            <p className={styles.headActions}>
              <Link className="btn btn-primary" href="/treasury">
                Open the treasury
              </Link>
            </p>
          </div>
        </header>
        <div className={styles.treasury}>
          <div className={styles.planned}>
            <p className={styles.figureNote}>The route creator fees will take. The lines are dotted because nothing has moved yet.</p>
            <PlannedFlow />
          </div>
          <LaunchFacts />
        </div>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="supply-title">
        <header className={styles.head}>
          <h2 id="supply-title" className="t-section">
            Understand what happened to the supply.
          </h2>
          <div className={styles.headSide}>
            <p className="t-lead">A burn removes tokens for good. A lock only holds them still. Agate keeps the two apart and says what every percentage is a share of.</p>
            <p className={styles.headActions}>
              <Link className="btn btn-line" href="/supply">
                Open the supply calculator
              </Link>
            </p>
          </div>
        </header>
        <SupplyFigure {...supply} />
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="projects-title">
        <header className={styles.head}>
          <h2 id="projects-title" className="t-section">
            Discover projects.
          </h2>
          <div className={styles.headSide}>
            <p className="t-lead">Tokens Agate lists by name. Each mint is checked on chain, and each wallet shown is one the project has published itself.</p>
            <p className={styles.headActions}>
              <Link className="btn btn-line" href="/projects">
                All projects
              </Link>
            </p>
          </div>
        </header>
        <ProjectRows limit={6} />
        <p className={styles.footnote}>A listing is not an endorsement. Agate rates no project and is not a partner of any project shown.</p>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="method-title">
        <div className={styles.method}>
          <header>
            <h2 id="method-title" className="t-section">
              What Agate knows,
              <br />
              and what it does not.
            </h2>
            <p className={styles.headActions}>
              <Link className="btn btn-line" href="/docs/methodology">
                Read the method
              </Link>
            </p>
          </header>
          <div>
            <dl className={styles.kinds}>
              {METHOD.map((m) => (
                <div key={m.term}>
                  <dt>{m.term}</dt>
                  <dd>{m.text}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.footnote}>Solana mainnet, finalized transactions. Agate only reads: it never asks for a signature, a transfer or a wallet connection.</p>
          </div>
        </div>
      </section>

      <section className={`night ${styles.closing}`} aria-labelledby="closing-title">
        <div className={`page ${styles.closingInner}`}>
          <div className={styles.closingText}>
            <h2 id="closing-title" className="t-section">
              Every network
              <br />
              starts somewhere.
            </h2>
            <p className={`t-lead ${styles.lead}`}>Paste a wallet, a token mint or a transaction signature and follow where the value went.</p>
            <div className={styles.search}>
              <SearchBox variant="hero" />
            </div>
          </div>
          <RootField />
        </div>
      </section>
    </>
  );
}
