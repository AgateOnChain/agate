import type { Metadata } from "next";
import Link from "next/link";
import { DraftNotice, OpenPoints, Updated } from "@/components/legal/Draft";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { AGATE_TOKEN, agateMint } from "@/lib/registry/agate";
import { OPEN_LEGAL_POINTS } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "What you may do with Agate and what it does not promise. A draft that is not yet reviewed.",
};

const CONTENTS: [string, string][] = [
  ["what", "What Agate is"],
  ["use", "Using the site"],
  ["game", "The game"],
  ["advice", "No advice"],
  ["data", "Accuracy and availability"],
  ["third", "Projects and other sites"],
  ["token", "The Agate token"],
  ["content", "Agate's own content"],
  ["liability", "Liability"],
  ["changes", "Changes"],
  ["open", "Still open"],
];

const symbol = `$${AGATE_TOKEN.symbol}`;
const launched = agateMint() !== null;

export default function Page() {
  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Terms of use</h1>
        <p className="t-lead">What you may do with Agate and what it does not promise.</p>
        <Updated />
        <DraftNotice />
      </header>

      <nav aria-label="On this page">
        <ol className={reading.contents}>
          {CONTENTS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`}>{label}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className={`${sheet.prose} ${reading.text}`}>
        <h2 id="what">What Agate is</h2>
        <p>
          Agate is a website that reads public data from the Solana blockchain and shows it: transfers between addresses, the rules of a token and the activity of wallets that projects have published. It is a preview and can
          change at any time.
        </p>
        <p>Agate only reads. It has no accounts, holds no funds, sends no transactions and never asks you to connect a wallet or sign anything.</p>

        <h2 id="use">Using the site</h2>
        <p>You may use Agate free of charge to look up any Solana address or transaction. In return:</p>
        <ul>
          <li>Do not overload the service. Request limits apply, and getting around them is not allowed.</li>
          <li>Do not try to break the site, reach its servers in ways the pages do not offer, or use it to attack others.</li>
          <li>
            Do not present what Agate shows as proof of who owns an address. A transfer between two addresses does not show that. <Link href="/docs/methodology#line">The methodology page</Link> explains why.
          </li>
          <li>Do not use Agate to harass anyone or to expose a person&apos;s identity.</li>
        </ul>

        <h2 id="game">The game</h2>
        <p>
          <Link href="/play">The game</Link> is free and needs no wallet and no payment. A name in its ranking must not insult anyone or pretend to be someone else. Play with your own hands: runs made by a program, and names
          that break these rules, can be taken out of the ranking.
        </p>
        <p>
          A place in the ranking is not a claim to anything. There is a prize only while <Link href="/play">the Play page</Link> names one, and its rules stand there: what is won, by whom and until when. Whether such a prize needs a
          permit is one of the open points below.
        </p>

        <h2 id="advice">No advice</h2>
        <p>
          Nothing on Agate is financial, investment, legal or tax advice, and nothing is a recommendation to buy, sell or hold anything. Decisions you make are your own. <Link href="/legal/disclaimer">The disclaimer</Link>{" "}
          says more.
        </p>

        <h2 id="data">Accuracy and availability</h2>
        <p>
          Agate reads from Solana through RPC providers it does not run. What it shows can be incomplete or delayed, and a page can fail to load. Each page says which period it covers and what could not be read.{" "}
          <Link href="/docs/data-sources">The data sources page</Link> describes the limits.
        </p>
        <p>The site is provided as it is. There is no promise that it is available, complete or free of errors, and it can be changed or taken offline without notice.</p>

        <h2 id="third">Projects and other sites</h2>
        <p>
          A project that appears on Agate is not endorsed, rated or checked for quality by Agate, and Agate is not affiliated with it. Names and marks of projects belong to their owners and are used only to say what an
          address is.
        </p>
        <p>Links lead to explorers and project websites that Agate does not run and is not responsible for.</p>

        <h2 id="token">The Agate token</h2>
        {launched ? (
          <p>
            {symbol} exists, and its mint address is published on <Link href="/treasury">the Treasury page</Link>. Nothing on this site is an offer to sell it or an invitation to buy it. Agate makes no statement about its
            price or its future value.
          </p>
        ) : (
          <p>
            {symbol} has not launched and has no mint address. Nothing on this site is an offer to sell a token or an invitation to buy one. A token that uses the name today does not come from this project.
          </p>
        )}

        <h2 id="content">Agate&apos;s own content</h2>
        <p>
          The name Agate, the emblem, the design and the texts of this site belong to the project. <Link href="/brand">The brand page</Link> says how the name and the emblem may be used. The chain data Agate displays is
          public and belongs to no one.
        </p>

        <h2 id="liability">Liability</h2>
        <p>
          As far as the law allows, the operator is not liable for losses that result from relying on what this site shows or from the site being unavailable. This sentence is a placeholder. The final wording depends on the
          operator and the law that applies, and both are still open.
        </p>

        <h2 id="changes">Changes</h2>
        <p>When these terms change, the new text is published on this page with its date.</p>

        <OpenPoints points={[OPEN_LEGAL_POINTS.operator, OPEN_LEGAL_POINTS.law, "The final wording on liability.", "Whether a minimum age applies.", "The rules of a prize in the game, and whether it needs a permit where players live.", OPEN_LEGAL_POINTS.review]} />
      </div>
    </article>
  );
}
