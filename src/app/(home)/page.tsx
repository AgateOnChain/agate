import Link from "next/link";
import { Address } from "@/components/Address";
import { CutStone } from "@/components/agate/CutStone";
import { Building, CommitTotal, WeekBars } from "@/components/home/Building";
import { OfficialTiles } from "@/components/home/OfficialTiles";
import { Round, Shares, Stones, Trace, Trades } from "@/components/home/Motifs";
import { RootField } from "@/components/home/RootField";
import { RootFigure } from "@/components/home/RootFigure";
import { SplitStone } from "@/components/home/SplitStone";
import { PlayTile, WalletTile } from "@/components/home/Start";
import { TokenFigure } from "@/components/home/TokenFigure";
import { TrendingRows } from "@/components/projects/TrendingRows";
import { SealedExample } from "@/components/Sealed";
import { SearchBox } from "@/components/SearchBox";
import { LaunchBrief, PlannedFlow } from "@/components/treasury/OwnTreasury";
import tiles from "@/components/Tiles.module.css";
import buildLog from "@/content/build-log.json";
import { OWN_RECORDING } from "@/content/recorded";
import { longDate, since } from "@/lib/build/history";
import { LIVE } from "@/lib/graph/live";
import { ROOTS_ILLUSTRATION } from "@/lib/home/illustration";
import { readingFrom } from "@/lib/home/recorded";
import { TRENDING_LIMIT } from "@/lib/market/trending";
import { OPEN_LOOKUPS } from "@/lib/private/mode";
import { AGATE_TOKEN, agateMint } from "@/lib/registry/agate";
import styles from "./page.module.css";

/** The three things a network answers, in the order a reader asks them. */
const ANSWERS = [
  {
    tone: "paper",
    title: "Who holds it?",
    text: "The largest accounts grouped by the wallet that owns them, each drawn as large as its share of the supply.",
    Motif: Shares,
  },
  {
    tone: tiles.sand,
    title: "Who just traded it?",
    text: "Buys run out of the pool in green, sells run back in red. New ones join the picture while you watch.",
    Motif: Trades,
  },
  {
    tone: tiles.deep,
    title: "Where did the funds come from?",
    text: "Open any wallet and step back to the transfer that first funded it, one address at a time.",
    Motif: Trace,
  },
];

/** The four kinds of statement on the site. Every figure on a page is one of the first three. */
const METHOD: { term: string; text: string; tone: string }[] = [
  {
    term: "Read from the chain",
    text: "Transfers, burns, balances, account owners and total supply come from finalized Solana data. Every transfer leads to the signature it came from.",
    tone: "paper",
  },
  {
    term: "Derived by Agate",
    text: "Sums, shares and matches are computed from those transactions in whole base units, and the page says how each one is formed.",
    tone: tiles.sand,
  },
  {
    term: "Stated by the project",
    text: "Wallet roles and fee policies are quoted from the project with their source. Agate sets them next to what it observed and does not vouch for them.",
    tone: tiles.brown,
  },
  {
    term: "Not claimed",
    text: "Who controls an address. A transfer shows that value moved between two addresses, never that they belong to the same person.",
    tone: tiles.plain,
  },
];

export default function Home() {
  // Agate's own wallets, once its token exists. Until then the page explains with an illustration and shows no figures.
  const own = OWN_RECORDING ? readingFrom(OWN_RECORDING) : null;
  const symbol = AGATE_TOKEN.symbol;
  const mint = agateMint();

  return (
    <>
      <div className={styles.top}>
        <header className={`page ${styles.hero}`}>
          {OPEN_LOOKUPS ? (
            <h1 className="t-hero">
              Follow the roots.
              <br />
              See where value flows.
            </h1>
          ) : (
            <h1 className="t-hero">
              Look up any wallet.
              <br />
              No server knows it was you.
            </h1>
          )}
          <div>
            <p>
              {OPEN_LOOKUPS
                ? "Paste a wallet to see where its value went, or a token to see who holds it and how clean those wallets look."
                : "See where a wallet's value went, or who holds a token. One server knows you asked, another one knows what for."}
            </p>
            <SearchBox variant="hero" />
            {mint && (
              <div className={styles.contract}>
                <span>${symbol} contract address</span>
                <Address value={mint} full noun="contract address" />
              </div>
            )}
          </div>
        </header>

        <div className={`page ${styles.bento}`}>
          <PlayTile className={styles.play} />
          <WalletTile className={styles.wallet} />

          <section className={`${tiles.tile} ${tiles.brown} ${styles.stone}`}>
            <div className={styles.cut}>
              <CutStone />
            </div>
            <h2>Every token is a cut stone.</h2>
            <p>Pools at the core, the largest holders around them, every buyer and seller at the rim.</p>
            <p className={styles.actions}>
              <Link className="btn btn-primary" href="/projects">
                Open one
              </Link>
            </p>
          </section>

          <section className={`paper ${tiles.tile} ${styles.holders}`}>
            <h2 className={tiles.title}>
              Every large holder,
              <br />
              with its share
            </h2>
            <Shares className={styles.shares} />
            <strong className={tiles.figure}>40</strong>
            <p className={tiles.text}>largest accounts of a token, grouped by owner.</p>
          </section>

          <section className={`${tiles.tile} ${tiles.sand} ${styles.live}`}>
            <h2 className={tiles.title}>
              New trades
              <br />
              appear by themselves
            </h2>
            <Round seconds={LIVE.every / 1000} className={styles.round} />
            <strong className={tiles.figure}>
              {LIVE.every / 1000}
              <small>s</small>
            </strong>
            <p className={tiles.text}>between two looks at the chain while a network is open.</p>
          </section>

          <Link href="/projects" className={`${tiles.tile} ${tiles.deep} ${styles.ten}`}>
            <h2 className={tiles.title}>
              Trading hottest
              <br />
              this hour
            </h2>
            <Stones count={TRENDING_LIMIT} className={styles.stones} />
            <strong className={tiles.figure}>{TRENDING_LIMIT}</strong>
            <p className={tiles.text}>tokens, and each one opens as its own network.</p>
          </Link>

          <a href="#building" className={`${tiles.tile} ${tiles.plain} ${styles.commits}`}>
            <h2 className={tiles.title}>
              Commits,
              <br />
              day by day
            </h2>
            <WeekBars className={styles.week} letters={false} />
            <strong className={tiles.figure}>
              <CommitTotal />
            </strong>
            <p className={tiles.text}>since {longDate(since(buildLog))}.</p>
          </a>

          <section className={`paper ${tiles.tile} ${styles.safe}`}>
            <h2 className={tiles.title}>
              Nothing to sign,
              <br />
              nothing to connect
            </h2>
            <strong className={tiles.figure}>0</strong>
            <p className={tiles.text}>wallet connections or signatures. Agate only reads.</p>
          </section>
        </div>
      </div>

      {OPEN_LOOKUPS ? <OpenLookups /> : <PrivateLookups />}

      <section className={`page ${styles.section}`} aria-labelledby="token-title">
        <header className={tiles.head}>
          <h2 id="token-title" className="t-section">
            See who holds a token,
            <br />
            and who just bought.
          </h2>
          <p className={tiles.note}>Select the token, an address or a line. This one is made up, a real one opens from its mint address.</p>
        </header>
        <div className={`${tiles.tile} ${tiles.plain}`}>
          <TokenFigure />
        </div>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="trending-title">
        <header className={tiles.head}>
          <h2 id="trending-title" className="t-section">
            Trading this hour.
          </h2>
          <p className={tiles.note}>The tokens trading hottest on Solana right now. Open one and Agate draws its wallets.</p>
        </header>
        <TrendingRows limit={5} />
        <p className={styles.more}>
          <Link className="btn btn-quiet" href="/projects">
            See all {TRENDING_LIMIT}
          </Link>
        </p>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="answers-title">
        <header className={tiles.head}>
          <h2 id="answers-title" className="t-section">
            One address.
            <br />
            Three answers.
          </h2>
          <p className={tiles.note}>The same reading of the chain, asked three times. Nothing is estimated and nothing is guessed.</p>
        </header>
        <ol className={styles.answers}>
          {ANSWERS.map(({ tone, title, text, Motif }) => (
            <li key={title}>
              <article className={`${tone} ${tiles.tile} ${styles.answer}`}>
                <div>
                  <h3 className="t-product">{title}</h3>
                  <p>{text}</p>
                </div>
                <Motif className={styles.motif} />
              </article>
            </li>
          ))}
        </ol>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="roots-title">
        <header className={tiles.head}>
          <h2 id="roots-title" className="t-section">
            From one wallet
            <br />
            to the wider network.
          </h2>
          <p className={tiles.note}>Every root is a pair of addresses that exchanged value, with the amounts, the times and the signatures behind it.</p>
        </header>
        <div className={`${tiles.tile} ${tiles.plain}`}>
          <RootFigure data={own?.roots ?? ROOTS_ILLUSTRATION} recorded={own?.recorded} />
        </div>
      </section>

      <section id="building" className={`page ${styles.section}`} aria-labelledby="building-title">
        <header className={tiles.head}>
          <h2 id="building-title" className="t-section">
            What was built this week.
          </h2>
          <p className={tiles.note}>Read straight from the project&apos;s git history. No number here is typed in by hand.</p>
        </header>
        <Building />
      </section>

      <section id="official" className={`page ${styles.section}`} aria-labelledby="official-title">
        <header className={tiles.head}>
          <h2 id="official-title" className="t-section">
            Find the real Agate.
          </h2>
          <p className={tiles.note}>GitHub, X and the contract address. What is not listed here does not come from this project.</p>
        </header>
        <OfficialTiles />
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="treasury-title">
        <header className={tiles.head}>
          <h2 id="treasury-title" className="t-section">
            A treasury anyone
            <br />
            can recount.
          </h2>
          <p className={tiles.note}>
            {mint ? `$${symbol} has launched. Once its fee wallets are published, every` : `$${symbol} has not launched. When it has, every`} fee claim, where it was sent and every burn is listed with its
            transaction.
          </p>
        </header>
        <div className={styles.treasury}>
          <PlannedFlow />
          <LaunchBrief />
        </div>
        <p className={styles.more}>
          <Link className="btn btn-quiet" href="/treasury">
            Open the treasury
          </Link>
        </p>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="method-title">
        <header className={tiles.head}>
          <h2 id="method-title" className="t-section">
            What Agate knows,
            <br />
            and what it does not.
          </h2>
          <p className={tiles.note}>
            Every statement on this site is one of four kinds.{" "}
            <Link className="link" href="/docs/methodology">
              Read the method
            </Link>
          </p>
        </header>
        <dl className={styles.method}>
          {METHOD.map((m) => (
            <div key={m.term} className={`${m.tone} ${tiles.tile}`}>
              <dt className="t-product">{m.term}</dt>
              <dd>{m.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={`page ${styles.section}`} aria-labelledby="closing-title">
        <div className={`${tiles.tile} ${tiles.deep} ${styles.closing}`}>
          <div className={styles.closingText}>
            <h2 id="closing-title" className="t-section">
              Every network
              <br />
              starts somewhere.
            </h2>
            <p>Paste a wallet, a token mint or a transaction signature and follow where the value went.</p>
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

/** What a private lookup is, for a copy of Agate that has a partner. */
function PrivateLookups() {
  return (
    <section className={`page ${styles.section}`} aria-labelledby="private-title">
      <header className={tiles.head}>
        <h2 id="private-title" className="t-section">
          Your searches say more
          <br />
          than your wallet does.
        </h2>
        <p className={tiles.note}>Whoever looks up the same small wallet every morning probably owns it. That is how a search gives away a name.</p>
      </header>
      <div className={styles.split}>
        <SplitStone />
      </div>
      <div className={styles.private}>
        <div className={`${tiles.tile} ${tiles.deep} ${styles.sealed}`}>
          <h3 className="t-product">This is all Agate gets</h3>
          <p>A question about one wallet, sealed in your browser. The same question never looks the same twice.</p>
          <SealedExample question="/api/account/11111111111111111111111111111111" />
        </div>
        <div className={`paper ${tiles.tile}`}>
          <h3 className="t-product">Two halves, two servers</h3>
          <p>Agate knows that someone asked. Its partner knows what was asked. To put the two together, someone would need both.</p>
        </div>
        <div className={`${tiles.tile} ${tiles.sand}`}>
          <h3 className="t-product">It hides your looking, not your trading</h3>
          <p>Everything a wallet does on Solana stays public. What disappears is the trace of who looked at it.</p>
          <p className={styles.actions}>
            <Link className="btn btn-primary" href="/docs/private-lookups">
              What it does not hide
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}

/** What happens to a search on a copy of Agate that answers it itself. It promises no more than that copy keeps. */
function OpenLookups() {
  return (
    <section className={`page ${styles.section}`} aria-labelledby="searches-title">
      <header className={tiles.head}>
        <h2 id="searches-title" className="t-section">
          No account.
          <br />
          No list of your searches.
        </h2>
        <p className={tiles.note}>Agate reads Solana for you and writes down neither who asked nor what for.</p>
      </header>
      <div className={styles.kept}>
        <div className={`${tiles.tile} ${tiles.deep}`}>
          <h3 className="t-product">Not in the address</h3>
          <p>What you look up stands behind the # in the address bar. Browsers keep that part to themselves and send it to no server.</p>
        </div>
        <div className={`paper ${tiles.tile}`}>
          <h3 className="t-product">Not in a log</h3>
          <p>Agate&apos;s server fetches the answer and forgets who asked. Its code writes no search into a log. Recent searches stay in your own browser.</p>
        </div>
        <div className={`${tiles.tile} ${tiles.sand}`}>
          <h3 className="t-product">Not hidden from Agate yet</h3>
          <p>While it answers, the server sees both you and your question. Splitting the two between two servers is built, but not switched on here.</p>
          <p className={styles.actions}>
            <Link className="btn btn-primary" href="/docs/private-lookups">
              What Agate sees
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}
