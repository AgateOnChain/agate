import type { Metadata } from "next";
import Link from "next/link";
import { DraftNotice, OpenPoints, Updated } from "@/components/legal/Draft";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import { OPEN_LEGAL_POINTS } from "@/lib/site";

export const metadata: Metadata = {
  title: "Disclaimer",
  description: "Agate gives no financial advice, makes no claims about who owns an address and does not guarantee that its data is complete.",
};

const symbol = `$${AGATE_TOKEN.symbol}`;
const launched = AGATE_TOKEN.launch !== null;

export default function Page() {
  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Disclaimer</h1>
        <p className="t-lead">What Agate&apos;s pages do and do not tell you.</p>
        <Updated />
        <DraftNotice />
      </header>

      <div className={`${sheet.prose} ${reading.text}`}>
        <h2 id="advice">No financial advice</h2>
        <p>
          Agate shows public records and arithmetic on them. Nothing on it is financial, investment, legal or tax advice, and nothing is a recommendation to buy, sell or hold anything. Prices on Agate come from a market
          data service and describe past trades. Agate makes no statement about what a token is or will be worth.
        </p>

        <h2 id="ownership">Transfers, not ownership</h2>
        <p>
          A line between two addresses means that at least one finalized transfer was observed between them. It does not show that they belong to the same person, that they cooperate or why the transfer happened. Agate does
          not say who controls an address.
        </p>

        <h2 id="complete">No guarantee of completeness</h2>
        <p>
          Agate reads through RPC providers it does not run, loads histories in parts and reads only a limited number of a wallet&apos;s token accounts. A figure covers the period the page names. Transfers outside that
          period, and transfers the page says it could not read, are not in it. <Link href="/docs/data-sources">The data sources page</Link> describes these limits.
        </p>

        <h2 id="market">Market data</h2>
        <p>
          The trending list and the price history on a token&apos;s page come from GeckoTerminal, a market data service that Agate does not run. Agate repeats them with their source and the time they were read and
          does not check them against the chain. They can be late, incomplete or wrong. A price history covers one pool, and a token can trade at other prices elsewhere.
        </p>

        <h2 id="names">Names</h2>
        <p>
          The name and symbol of a token are whatever its creator wrote, and anyone can give a token any name. Only the mint address identifies a token. The role of a wallet on a project page is the project&apos;s own
          statement, quoted with its source. Agate does not vouch for either.
        </p>

        <h2 id="projects">Projects</h2>
        <p>
          Agate is not affiliated with, endorsed by or a partner of any project it shows. A listing is not a rating and says nothing about a project&apos;s quality or safety. Agate gives no scores and no verdicts.
        </p>

        <h2 id="treasury">Treasury pages</h2>
        <p>
          A treasury page compares what a project says it does with fees and what its published wallets did on the chain. It is a reading of public transfers. It is not an audit and not a statement of accounts, and it
          covers only the wallets the project has published.
        </p>

        <h2 id="token">The Agate token</h2>
        {launched ? (
          <p>
            {symbol} exists, and its mint address is published on <Link href="/treasury">the Treasury page</Link>. Compare every character of the address before you act on it. Agate makes no promise about its price.
          </p>
        ) : (
          <p>
            {symbol} has not launched and has no mint address. A token that uses the name today does not come from this project. When it launches, the address is published on{" "}
            <Link href="/treasury">the Treasury page</Link>.
          </p>
        )}

        <h2 id="examples">Examples and the calculator</h2>
        <p>
          <Link href="/supply">The supply calculator</Link> works with numbers you enter. Its starting values are a made-up example and are marked as one. Its results are arithmetic and say nothing about a price.
        </p>

        <OpenPoints points={[OPEN_LEGAL_POINTS.operator, OPEN_LEGAL_POINTS.review]} />
      </div>
    </article>
  );
}
