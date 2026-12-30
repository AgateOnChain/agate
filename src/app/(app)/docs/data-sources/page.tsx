import type { Metadata } from "next";
import Link from "@/components/Link";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { LIVE } from "@/lib/graph/live";
import { rootsHref } from "@/lib/look";
import { marketAccess } from "@/lib/market/access";
import { CANDLE_PLANS } from "@/lib/market/candles";
import { PRICE_FRESH_MS, PRICE_KEEP_MS, PRICE_NONE_MS } from "@/lib/market/price";
import { TRENDING_FRESH_MS, TRENDING_KEEP_MS } from "@/lib/market/reader";
import { TRENDING_LIMIT, TRENDING_SOURCE } from "@/lib/market/trending";
import { LOOKUPS_LABEL, OPEN_LOOKUPS } from "@/lib/private/mode";
import { REQUEST_LIMITS } from "@/lib/server/respond";
import { limits } from "@/lib/solana/fetch";
import { shortAddress } from "@/lib/solana/format";
import { allBuiltInLabels } from "@/lib/solana/labels";
import { TTL } from "@/lib/solana/rpc";
import type { LabelKind } from "@/lib/solana/types";

export const metadata: Metadata = {
  title: "Data sources",
  description: "Which servers Agate reads Solana through, where its market data comes from, how fresh each kind of data is, how far back it reads and which limits apply.",
};

const CONTENTS: [string, string][] = [
  ["providers", "Where the data comes from"],
  ["market", "Market data"],
  ["finality", "Finalized only"],
  ["freshness", "How fresh it is"],
  ["history", "How far back it reads"],
  ["limits", "Limits"],
  ["failures", "When something cannot be read"],
  ["tokens", "Token names"],
  ["labels", "Names kept in the code"],
];

const LABEL_KIND: Record<LabelKind, string> = {
  program: "Program",
  dex: "Exchange or liquidity program",
  lock: "Lock or vesting program",
  mint: "Token mint",
  treasury: "Treasury",
  burn: "Burn",
  exchange: "Exchange",
  vault: "Derived account",
  system: "Basic program",
};

function span(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} seconds`;
  if (s < 3600) return s === 60 ? "1 minute" : `${Math.round(s / 60)} minutes`;
  return s === 3600 ? "1 hour" : `${Math.round(s / 3600)} hours`;
}

/** Who reads Solana for this copy of Agate, at the start of a sentence. */
/** How this copy asks the market source, as it was set when the site was built. */
const MARKET = marketAccess();
const READER = OPEN_LOOKUPS ? "Agate's server" : "The partner";

export default function Page() {
  const lim = limits();
  const labels = Object.entries(allBuiltInLabels()).sort((a, b) => a[1].kind.localeCompare(b[1].kind) || a[1].name.localeCompare(b[1].name));

  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Data sources</h1>
        <p className="t-lead">Which servers Agate reads Solana through, where its market data comes from, how fresh each kind of data is, how far back it reads and which limits apply.</p>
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
        <h2 id="providers">Where the data comes from</h2>
        <p>
          Agate reads Solana mainnet through RPC nodes, the servers that answer questions about the chain.{" "}
          {OPEN_LOOKUPS ? (
            <>
              Your browser never talks to a node. It asks Agate&apos;s server, and that asks the node. <Link href="/docs/private-lookups">{LOOKUPS_LABEL}</Link> says what the server sees.
            </>
          ) : (
            <>
              Your browser never talks to a node, and neither does Agate&apos;s own server. Your browser seals the question, Agate passes it on unread, and a partner opens it and asks the node.{" "}
              <Link href="/docs/private-lookups">{LOOKUPS_LABEL}</Link> explains why.
            </>
          )}
        </p>
        <p>{READER} asks in this order:</p>
        <ul>
          <li>Helius, when it has a key for it. The key never leaves {OPEN_LOOKUPS ? "the server" : "the partner"}.</li>
          <li>An RPC endpoint of its own choice, when one is set.</li>
          <li>The public endpoints api.mainnet-beta.solana.com and solana-rpc.publicnode.com, unless they are switched off.</li>
        </ul>
        <p>
          Without a key only the public endpoints are left. They are slow, limit requests tightly and do not serve every method. Pages then take longer to fill, and finding the largest accounts of a widely held token can take
          up to a minute.
        </p>
        <p>Agate has no database of its own for chain data. Nothing is collected in advance: an address is read when someone opens it.</p>

        <h2 id="market">Market data</h2>
        <p>
          Two things on Agate are not read from the chain: the {TRENDING_LIMIT} tokens trending in the last hour, on <Link href="/projects">the Projects page</Link> and the home page, and the price history on a
          token&apos;s page. Both come from the public interface of{" "}
          <a href={TRENDING_SOURCE.url} target="_blank" rel="noopener noreferrer">
            {TRENDING_SOURCE.name}
          </a>
          . {OPEN_LOOKUPS ? "Agate's server asks for both" : "Agate's server asks for the list and the partner for a price history"}, so your browser still talks to Agate only.
        </p>
        <p>
          <strong>These figures are a third party&apos;s, not a reading of the chain.</strong> That is why none of them is shown in green, why each names its source and the time it was read, and why a place on the list
          or a line on a chart is neither a recommendation nor a statement about a token.
        </p>

        <h3 id="trending">The trending list</h3>
        <p>
          The ranking, prices, volumes and counts of buyers and sellers are the source&apos;s. The server keeps the answer for {span(TRENDING_FRESH_MS)}, so visitors share one reading. Opening a row reads the token from
          Solana like any other address.
        </p>
        <p>
          {TRENDING_SOURCE.name} ranks pools, and one token can have many. Agate shows each token once, at the place of its best-ranked pool and with that pool&apos;s figures. Wrapped SOL and the dollar coins are left out,
          because on such a list they are only the other side of a pair. Names and symbols are passed on as the source reports them.
        </p>
        <p>
          If the list cannot be read, the last one stays up for at most {span(TRENDING_KEEP_MS)}, with the time it was read. After that the page says the list is unavailable and shows no figures.
        </p>

        <h3 id="price">A token&apos;s price history</h3>
        <p>
          The section &quot;Price&quot; on a token&apos;s page shows candles: the first, highest, lowest and last price of each interval and the volume traded in it, in US dollars, as the source reports them for one
          pool. The pool is the first one the source lists for the token. For a token on the trending list it is the pool its row there is taken from, so that the row and the chart agree. Another pool can trade at another price, and
          trades in the token&apos;s other pools are not part of the picture.
        </p>
        <p>How far back the candles reach at first depends on the age of the pool, so that a pool opened this morning is not drawn as a week of nothing:</p>
        <div className={`${sheet.table} ${sheet.tableShort}`} role="region" aria-label="Which candles are read for a pool of which age" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Age of the pool</th>
                <th scope="col">Period shown</th>
                <th scope="col">One candle</th>
              </tr>
            </thead>
            <tbody>
              {CANDLE_PLANS.map((plan, i) => (
                <tr key={plan.spanLabel}>
                  <td>{i + 1 < CANDLE_PLANS.length ? `Younger than ${plan.spanLabel}` : "Older, or of an age the source does not give"}</td>
                  <td>{plan.spanLabel}</td>
                  <td>{plan.stepLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Above the chart you can choose another period: any shorter one, and 90 days in candles of one day for a pool that is at least 7 days old. Each period is a reading of its own, made only when somebody chooses it.
        </p>
        <p>
          Every row of the source&apos;s answer is checked before it is drawn. Its time and its figures have to be numbers, its lowest price has to be above zero, its highest cannot lie below its lowest, and its first
          and last price have to lie between the two. A row that fails is left out, and the caption under the chart says how many were. On a narrow screen Agate joins neighbouring candles into larger ones so that each
          stays readable. The caption says so, and the table view lists the source&apos;s own candles one by one.
        </p>
        <p>
          Three figures stand above the chart. The last price is the close of the newest candle, and the volume is the sum over the candles read. The change is the one figure Agate works out itself, from the first
          open shown to the last close, and it says so next to the number.
        </p>
        <p>
          A history is read when its section comes near your screen, not when the page opens, and {OPEN_LOOKUPS ? "Agate's server" : "the partner"} keeps it for {span(PRICE_FRESH_MS)}. If the source cannot be read, the last history stays up for at most{" "}
          {span(PRICE_KEEP_MS)}, with the time it was read. A token for which the source lists no pool gets a sentence that says so and no chart, and the source is asked about it again after {span(PRICE_NONE_MS)}.
        </p>

        <h3 id="market-limit">The source&apos;s limit</h3>
        <p>
          {MARKET.keyed
            ? "Agate asks the source's open interface first. It allows about five requests a minute for each server address, a limit that is shared with other senders on that address and that can change. When those are used up, or when the source turns the address away, Agate asks with a key of its own, which only its servers hold. Agate's"
            : "Agate uses this interface without a key. The source then allows about five requests a minute for each server address, a limit that is shared with other senders on that address and that can change. Agate's"}{" "}
          server counts every request it sends there and stops at {MARKET.callsPerMinute} in any minute. A reading of the list takes one to three of them. A price history takes two the first time, one to learn the pool
          and one for its candles, and one when the pool is already known. All price histories together never take more than {MARKET.priceCallsPerMinute}.
        </p>
        <p>
          When the minute is used up, the price section says how many seconds are left and asks again by itself, up to three times. When the source answers that it is being asked too often, Agate asks it nothing for a
          minute.
        </p>
        <p>
          The count is held by one server process. A host that runs several gives each its own count, so the source&apos;s limit can still be reached there, and the page then says that the source is busy.
          {MARKET.keyed ? null : " The source does not recommend the keyless interface for a launched product. A copy that is given a CoinGecko key asks with it instead."}
        </p>

        <h2 id="finality">Finalized only</h2>
        <p>
          Every read asks for the finalized state: transactions, balances and token data. A finalized block can no longer be undone by the network. A transaction you sent a moment ago can be missing for a short while until
          it is finalized.
        </p>

        <h2 id="freshness">How fresh it is</h2>
        <p>What was read is kept for a short time, so that several visitors opening the same address do not each cost the provider a request.</p>
        <div className={sheet.table} role="region" aria-label="How long each kind of data is kept" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">What</th>
                <th scope="col">Kept for</th>
                <th scope="col">Why</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>A finalized transaction</td>
                <td>{span(TTL.transaction)}</td>
                <td>It can no longer change.</td>
              </tr>
              <tr>
                <td>The list of an address&apos;s transactions</td>
                <td>{span(TTL.signatures)}</td>
                <td>New ones arrive all the time.</td>
              </tr>
              <tr>
                <td>An account and its balance</td>
                <td>{span(TTL.account)}</td>
                <td>Balances change with every transfer.</td>
              </tr>
              <tr>
                <td>The largest accounts of a token</td>
                <td>{span(TTL.holders)}</td>
                <td>The request is costly for a node.</td>
              </tr>
              <tr>
                <td>A token&apos;s name and symbol</td>
                <td>{span(TTL.metadata)}</td>
                <td>They rarely change.</td>
              </tr>
              <tr>
                <td>The list of trending tokens</td>
                <td>{span(TRENDING_FRESH_MS)}</td>
                <td>Its source is free and asks for few requests.</td>
              </tr>
              <tr>
                <td>A token&apos;s price history</td>
                <td>{span(PRICE_FRESH_MS)}</td>
                <td>Its source asks for few requests, and only the newest candle still changes.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          {READER} also keeps a finished answer in its memory and gives it to whoever asks the same next, for between 15 seconds and one hour, depending on how quickly that kind of data changes. The newest transactions of
          an address are kept for 15 seconds at most. The list of trending tokens can come from the hosting network&apos;s shared cache as well. Explorer pages show the time of their last read.
        </p>

        <p>
          While a network is on screen, its page looks for newer transactions every {span(LIVE.every)} and adds them to the picture. It stops when the network is out of view, when another tab is in front and while a replay
          runs. When a provider refuses, the pause grows to as much as {span(LIVE.longest)}. On a very busy token more can happen between two looks than the page reads. It then says that some of the newest transactions are
          missing.
        </p>

        <h2 id="history">How far back it reads</h2>
        <p>
          A history is read newest first, {lim.pageSize} transactions at a time. The page says how many are loaded and which period they cover, and &quot;Load older activity&quot; extends it. A total always refers to the
          loaded period. Agate never calls a figure all-time unless the whole history is loaded.
        </p>
        <p>
          A token transfer to a wallet touches the wallet&apos;s token account and not the wallet itself, so the wallet&apos;s own list misses incoming token transfers it did not sign. Agate therefore also reads the lists of
          up to {lim.tokenAccountScan} of its token accounts, wrapped SOL and the large stablecoins first, then by balance, and says how many it read. Transfers into the remaining token accounts can be missing.
        </p>
        <p>
          <strong>Not every node keeps the whole ledger.</strong> A node that has dropped old blocks answers with what it still has, and nothing in the answer says that the rest is missing. Agate asks each provider for the
          oldest block it serves and reads lists of transactions only from providers that report the whole ledger. A single transaction that one provider no longer has is asked from the next.
        </p>

        <h2 id="limits">Limits</h2>
        <p>
          One connection can ask {REQUEST_LIMITS.ask} {OPEN_LOOKUPS ? "" : "sealed "}questions and request the trending list {REQUEST_LIMITS.trending} times and the project&apos;s newest commits {REQUEST_LIMITS.commits} times per minute.{" "}
          {OPEN_LOOKUPS ? "All questions count the same." : "Agate cannot tell what a question is about, so all of them count the same."} The game has limits of its own: {REQUEST_LIMITS.play} requests that hand in or change something and {REQUEST_LIMITS.board} looks at the ranking per minute.
          The count is held in the server&apos;s memory only and is removed once its minute has passed.{" "}
          <Link href="/legal/privacy">The privacy page</Link> says what else is and is not kept.
        </p>

        <h2 id="failures">When something cannot be read</h2>
        <p>
          <strong>Agate does not fill a gap with older or invented figures.</strong> When a provider limits requests, does not answer in time or does not serve a method, the affected part of the page says so and offers to try
          again. The rest of the page keeps what was read. A signature that no provider has as a finalized transaction is reported as not found.
        </p>

        <h2 id="tokens">Token names</h2>
        <p>
          A token&apos;s name and symbol are read from its mint, for a Token-2022 token that stores them there, or from its Metaplex metadata account. They are whatever the token&apos;s creator wrote, and Agate marks them as
          self-given.
        </p>
        <p>Agate does not load token images or the metadata files a token links to. Opening a page therefore never contacts a server chosen by a token&apos;s creator.</p>

        <h2 id="labels">Names kept in the code</h2>
        <p>These are all the programs, mints and shared accounts Agate names on its own. Each name comes from the source given next to it. Any other address is shown as an address.</p>
        <div className={sheet.table} role="region" aria-label="Names kept in the code" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Address</th>
                <th scope="col">Kind</th>
                <th scope="col">Taken from</th>
              </tr>
            </thead>
            <tbody>
              {labels.map(([address, label]) => (
                <tr key={address}>
                  <td>{label.name}</td>
                  <td>
                    <Link href={rootsHref(address)} className="exact">
                      {shortAddress(address, 6, 6)}
                    </Link>
                  </td>
                  <td>{LABEL_KIND[label.kind]}</td>
                  <td>{label.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </article>
  );
}
