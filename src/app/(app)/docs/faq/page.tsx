import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { LOOKUPS_LABEL, OPEN_LOOKUPS } from "@/lib/private/mode";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import { officialPlaces } from "@/lib/registry/official";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Short answers about using Agate: wallets, missing transfers, what a line means, listings, the token and what is stored.",
};

const symbol = `$${AGATE_TOKEN.symbol}`;
const launched = AGATE_TOKEN.launch !== null;
const { x } = officialPlaces();

const GROUPS: { id: string; title: string; items: { q: string; a: ReactNode }[] }[] = [
  {
    id: "using",
    title: "Using Agate",
    items: [
      {
        q: "Do I need a wallet or an account?",
        a: (
          <p>
            No. Agate only reads. It never asks you to connect a wallet, sign a message or send a transfer, and it has no accounts. The game&apos;s ranking asks for a name and nothing else. A page that claims to be Agate and asks for a signature or a seed phrase is not Agate.
          </p>
        ),
      },
      {
        q: "What can I look up?",
        a: <p>Any Solana address, any token by its mint address and any transaction signature. Agate reads Solana mainnet. It does not read Devnet or other chains.</p>,
      },
      {
        q: "Can Agate see what I look up?",
        a: OPEN_LOOKUPS ? (
          <p>
            Yes, while it answers. Agate&apos;s server reads Solana for you, so for that moment it has your connection and your question together. It writes neither into a log, and what you look up is not part of the
            page&apos;s address. <Link href="/docs/private-lookups">{LOOKUPS_LABEL}</Link> says what is kept and what is not.
          </p>
        ) : (
          <p>
            No. Your browser encrypts the question for a partner. Agate sees that someone asked and passes the sealed question on. The partner sees the question and is not told who asked.{" "}
            <Link href="/docs/private-lookups">{LOOKUPS_LABEL}</Link> explains how that works and what it does not hide.
          </p>
        ),
      },
      {
        q: "Why is a page slow, or says that requests are limited?",
        a: (
          <p>
            Agate reads live from RPC providers, and providers limit how many requests they answer. When that happens the page says so and offers to try again. It does not fill the gap with older or invented figures.{" "}
            <Link href="/docs/data-sources#providers">The data sources page</Link> shows which providers are asked.
          </p>
        ),
      },
    ],
  },
  {
    id: "network",
    title: "Reading the network",
    items: [
      {
        q: "Does a line between two wallets mean they belong to the same person?",
        a: (
          <p>
            No. A line means that at least one finalized transfer was observed between two addresses. Exchanges, apps, bots and strangers send to wallets they have nothing to do with. Agate does not say who controls an
            address.
          </p>
        ),
      },
      {
        q: "Why is a transfer I know about missing?",
        a: (
          <>
            <p>Usually for one of these reasons:</p>
            <ul>
              <li>It is not finalized yet. Agate reads finalized transactions only.</li>
              <li>It is older than the history loaded so far. &quot;Load older activity&quot; extends the period.</li>
              <li>It is a token transfer into one of the wallet&apos;s token accounts that Agate did not read. Only a limited number of token accounts are read per wallet, and the page says how many.</li>
              <li>A filter hides it. &quot;Reset&quot; clears the filters.</li>
              <li>It failed. A failed transaction is listed as failed and moves nothing.</li>
            </ul>
          </>
        ),
      },
      {
        q: "What does \"settled by a program\" mean?",
        a: (
          <p>
            A program can move SOL out of an account it controls without a transfer instruction. Agate sees the amount in the balances before and after, and marks it as derived. When the record does not establish who the
            other side was, Agate leaves it open instead of guessing.
          </p>
        ),
      },
      {
        q: "Why do totals differ from another explorer?",
        a: (
          <p>
            Agate resolves token accounts to their owner and leaves out movements between two accounts of the same owner, such as wrapping SOL or rent for an own token account. Its totals also cover only the loaded period,
            which the page names. <Link href="/docs/methodology#movements">The methodology page</Link> has the rules.
          </p>
        ),
      },
      {
        q: "Can Agate tell me who is behind an address?",
        a: <p>No. Agate names programs, well-known mints and wallets that a project has published itself, each with its source. It does not connect addresses to people and does not take names from user reports.</p>,
      },
    ],
  },
  {
    id: "tokens",
    title: "Tokens",
    items: [
      {
        q: "Does Agate rate tokens or warn about scams?",
        a: (
          <p>
            It gives no verdict. The holder check is one percentage: how much of what the largest wallets hold sits with wallets that show no warning sign, such as a bundle at the launch or a shared funder. You see every
            sign it is made of. It does not say whether a token is worth buying. Agate also shows who can create new tokens, freeze accounts or change fees, who the largest holders are and where a wallet&apos;s first SOL came from. What to make of that is
            your call.
          </p>
        ),
      },
      {
        q: "What is the difference between burned, locked and held by a treasury?",
        a: (
          <p>
            Burned tokens are destroyed and lower the total supply. Locked tokens still exist but cannot move until the lock ends. Tokens held by a treasury exist and can move whenever the holder decides.
          </p>
        ),
      },
      {
        q: "Where do the prices and the price chart come from?",
        a: (
          <p>
            From GeckoTerminal, a market data service. Agate reads no price from the chain. The trending list and the price history on a token&apos;s page name the source and the time of the reading, and the chart shows
            one pool, which the page names. Agate draws the chart itself from those figures, so opening it loads nothing from another server. <Link href="/docs/data-sources#market">The data sources page</Link> says what
            is asked and how often.
          </p>
        ),
      },
      {
        q: "How does a token get on the Projects page?",
        a: (
          <p>
            By being traded. The page shows the ten tokens GeckoTerminal ranks highest for the last hour, and nobody can apply or pay for a place through Agate. Any other token can be opened by its mint address.
          </p>
        ),
      },
      {
        q: "Is a place on that list an endorsement?",
        a: <p>No. It is a record of trading, repeated with its source. Agate is not affiliated with any token it shows and says nothing about its quality.</p>,
      },
    ],
  },
  {
    id: "agate",
    title: "Agate itself",
    items: [
      {
        q: "Is there an Agate token?",
        a: launched ? (
          <p>
            Yes. Its mint address is on <Link href="/treasury">the Treasury page</Link>. Compare every character of the address with what your wallet shows. A token with the same name and a different address is not from
            this project.
          </p>
        ) : (
          <p>
            Not yet. {symbol} has not launched and has no mint address. A token that uses the name today does not come from this project. At launch the address is published on{" "}
            <Link href="/treasury">the Treasury page</Link>.
          </p>
        ),
      },
      {
        q: "Can I win something in the game?",
        a: (
          <p>
            Not yet. No prize is set. When there is one, <Link href="/play">the Play page</Link> says what it is and how it is won. Taking part costs nothing, and you never have to connect a wallet: a player who wants a prize
            types in a Bitcoin or Solana address. Nobody from Agate will ask you for a payment, a signature or a recovery phrase to send you one.
          </p>
        ),
      },
      {
        q: "Does Agate trade or move funds?",
        a: (
          <p>
            No. This website only reads. It places no trades, runs no bot, holds no funds and cannot sign anything. The Treasury page shows what the wallets published by the project did, read from the chain, so that anyone
            can check it.
          </p>
        ),
      },
      {
        q: "Is anything here financial advice?",
        a: (
          <p>
            No. Agate shows public records and arithmetic on them. The prices on it are a market data service&apos;s record of past trades, repeated with their source, and nothing on Agate is a recommendation to buy,
            sell or hold anything.
          </p>
        ),
      },
      {
        q: "What does Agate store about me?",
        a: (
          <p>
            Nothing, unless you enter the ranking of the game. Then it keeps the name you picked, your points and hits and, if you give one, a payout address, until you delete them. Agate has no accounts, sets no cookies and
            runs no analytics. Recent searches and your watchlist are kept in your own browser. <Link href="/legal/privacy">The privacy page</Link> says what a request reveals, and <Link href="/legal/storage">the storage page</Link> shows and clears what is in your browser.
          </p>
        ),
      },
      {
        q: "How do I report a mistake?",
        a: x.href ? (
          <p>
            Write to{" "}
            <a className="link" href={x.href} target="_blank" rel="noopener noreferrer">
              {x.value} on X
            </a>{" "}
            and name the address or the transaction it is about. Agate never asks for a recovery phrase or a private key, so send neither to anyone.
          </p>
        ) : (
          <p>A public contact channel is not set up yet. When there is one, it will be listed here and in the footer.</p>
        ),
      },
    ],
  },
];

export default function Page() {
  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Questions and answers</h1>
        <p className="t-lead">Short answers about using Agate, reading the network, tokens and Agate itself.</p>
      </header>

      <nav aria-label="On this page">
        <ol className={reading.contents}>
          {GROUPS.map((g) => (
            <li key={g.id}>
              <a href={`#${g.id}`}>{g.title}</a>
            </li>
          ))}
        </ol>
      </nav>

      <div className={`${sheet.prose} ${reading.text}`}>
        {GROUPS.map((g) => (
          <section key={g.id} aria-labelledby={g.id}>
            <h2 id={g.id}>{g.title}</h2>
            {g.items.map((item) => (
              <div key={item.q}>
                <h3>{item.q}</h3>
                {item.a}
              </div>
            ))}
          </section>
        ))}
      </div>
    </article>
  );
}
