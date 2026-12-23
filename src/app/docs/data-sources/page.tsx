import type { Metadata } from "next";
import Link from "next/link";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { MARKET_CALLS_PER_MINUTE } from "@/lib/market/budget";
import { CANDLE_PLANS } from "@/lib/market/candles";
import { PRICE_CALLS_PER_MINUTE, PRICE_FRESH_MS, PRICE_KEEP_MS, PRICE_NONE_MS } from "@/lib/market/price";
import { TRENDING_FRESH_MS, TRENDING_KEEP_MS } from "@/lib/market/reader";
import { TRENDING_LIMIT, TRENDING_SOURCE } from "@/lib/market/trending";
import { PROJECTS } from "@/lib/registry/projects";
import { REQUEST_LIMITS } from "@/lib/server/respond";
import { PROVIDER_LABEL } from "@/lib/site";
import { limits } from "@/lib/solana/fetch";
import { shortAddress } from "@/lib/solana/format";
import { allBuiltInLabels } from "@/lib/solana/labels";
import { hasKeyedProvider, providerNames, TTL } from "@/lib/solana/rpc";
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
  ["projects", "Listed projects"],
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

export default function Page() {
  const providers = providerNames();
  const keyed = hasKeyedProvider();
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
          Agate reads Solana mainnet through RPC nodes, the servers that answer questions about the chain. Your browser never talks to a node. It asks Agate&apos;s server, and the server asks the node. That keeps provider
          keys on the server and out of the page.
        </p>
        <p>This deployment reads through:</p>
        <ul>
          {providers.map((p) => (
            <li key={p.name}>{PROVIDER_LABEL[p.name] ?? p.name}</li>
          ))}
        </ul>
        {!keyed && (
          <p>
            <strong>No keyed provider is configured.</strong> The public endpoints are slow, limit requests tightly and do not serve every method. Pages take longer to fill, and the largest accounts of a token cannot be
            shown.
          </p>
        )}
        <p>Agate has no database of its own for chain data. Nothing is collected in advance: an address is read when someone opens it.</p>

        <h2 id="market">Market data</h2>
        <p>
          Two things on Agate are not read from the chain: the {TRENDING_LIMIT} tokens trending in the last hour, on <Link href="/projects">the Projects page</Link> and the home page, and the price history on a
          token&apos;s page. Both come from the public interface of{" "}
          <a href={TRENDING_SOURCE.url} target="_blank" rel="noopener noreferrer">
            {TRENDING_SOURCE.name}
          </a>
          . Agate&apos;s server asks for them, so your browser still talks to Agate only.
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
          pool. The pool is the first one the source lists for the token. For a token on the trending list it is the pool its row there is taken from, so that the row and the chart agree. The page names the pool, and
          trades in the token&apos;s other pools are not part of the picture.
        </p>
        <p>How far back the candles reach depends on the age of the pool, so that a pool opened this morning is not drawn as a week of nothing:</p>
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
          Every row of the source&apos;s answer is checked before it is drawn. Its time and its figures have to be numbers, its lowest price has to be above zero, its highest cannot lie below its lowest, and its first
          and last price have to lie between the two. A row that fails is left out, and the caption under the chart says how many were. On a narrow screen Agate joins neighbouring candles into larger ones so that each
          stays readable. The caption says so, and the table view lists the source&apos;s own candles one by one.
        </p>
        <p>
          Three figures stand above the chart. The last price is the close of the newest candle, and the volume is the sum over the candles read. The change is the one figure Agate works out itself, from the first
          open shown to the last close, and it says so next to the number.
        </p>
        <p>
          A history is read when its section comes near your screen, not when the page opens, and the server keeps it for {span(PRICE_FRESH_MS)}. If the source cannot be read, the last history stays up for at most{" "}
          {span(PRICE_KEEP_MS)}, with the time it was read. A token for which the source lists no pool gets a sentence that says so and no chart, and the source is asked about it again after {span(PRICE_NONE_MS)}.
        </p>

        <h3 id="market-limit">The source&apos;s limit</h3>
        <p>
          Agate uses this interface without a key. The source then allows about five requests a minute for each server address, a limit that is shared with other senders on that address and that can change. Agate&apos;s
          server counts every request it sends there and stops at {MARKET_CALLS_PER_MINUTE} in any minute. A reading of the list takes one to three of them. A price history takes two the first time, one to learn the pool
          and one for its candles, and one when the pool is already known. All price histories together never take more than {PRICE_CALLS_PER_MINUTE}.
        </p>
        <p>
          When the minute is used up, the price section says how many seconds are left and asks again by itself, up to three times. When the source answers that it is being asked too often, Agate asks it nothing for a
          minute.
        </p>
        <p>
          The count is held by one server process. A host that runs several gives each its own count, so the source&apos;s limit can still be reached there, and the page then says that the source is busy. The source does
          not recommend the keyless interface for a launched product, so a key for it is on the list of things to do before launch.
        </p>

        <h2 id="finality">Finalized only</h2>
        <p>
          Every read asks for the finalized state: transactions, balances and token data. A finalized block can no longer be undone by the network. A transaction you sent a moment ago can be missing for a short while until
          it is finalized.
        </p>

        <h2 id="freshness">How fresh it is</h2>
        <p>The server keeps an answer for a short time, so that several visitors opening the same address do not each cost the provider a request.</p>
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
          Answers can also come from the hosting network&apos;s shared cache. There an answer counts as fresh for between 15 seconds and one hour, depending on how quickly that kind of data changes. For up to three times as
          long after that, the cache may hand out the old answer once more while it fetches a new one. Explorer pages show the time of their last read, and reloading the page reads again.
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
          One connection can make {REQUEST_LIMITS.account} address lookups, {REQUEST_LIMITS.activity} history requests, {REQUEST_LIMITS.tx} transaction lookups, {REQUEST_LIMITS.token} token lookups,{" "}
          {REQUEST_LIMITS.launch} readings of a creation block, {REQUEST_LIMITS.trending} requests for the trending list and {REQUEST_LIMITS.price} for a price history per minute. The count is held in the server&apos;s
          memory only and is removed once its minute has passed. <Link href="/legal/privacy">The privacy page</Link> says what else is and is not kept.
        </p>

        <h2 id="failures">When something cannot be read</h2>
        <p>
          <strong>Agate does not fill a gap with older or invented figures.</strong> When a provider limits requests, does not answer in time or does not serve a method, the affected part of the page says so and offers to try
          again. The rest of the page keeps what was read. A signature that no provider has as a finalized transaction is reported as not found.
        </p>

        <h2 id="tokens">Token names</h2>
        <p>
          A token&apos;s name and symbol are read from its mint, for a Token-2022 token that stores them there, or from its Metaplex metadata account. They are whatever the token&apos;s creator wrote. Agate marks them as
          self-given and checks by hand only the tokens in its project list.
        </p>
        <p>Agate does not load token images or the metadata files a token links to. Opening a page therefore never contacts a server chosen by a token&apos;s creator.</p>

        <h2 id="projects">Listed projects</h2>
        <p>
          <Link href="/projects">The project list</Link> is kept by hand in Agate&apos;s code. For each entry the mint was read from Solana and its on-chain name and symbol were compared with what the project shows. Wallets and
          their roles are taken from the project&apos;s own pages and quoted with the source. A listing is not an endorsement, a rating or a partnership.
        </p>
        <div className={sheet.table} role="region" aria-label="Listed projects" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Project</th>
                <th scope="col">Mint</th>
                <th scope="col">Checked on</th>
                <th scope="col">Source of the mint</th>
              </tr>
            </thead>
            <tbody>
              {PROJECTS.map((p) => (
                <tr key={p.slug}>
                  <td>
                    <Link href={`/projects/${p.slug}`}>{p.name}</Link>
                  </td>
                  <td>
                    <Link href={`/roots/${p.mint}`} className="mono">
                      {shortAddress(p.mint, 6, 6)}
                    </Link>
                  </td>
                  <td className="num">{p.checkedOn}</td>
                  <td>{p.provenance.mint.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 id="labels">Names kept in the code</h2>
        <p>These are all the programs and mints Agate names on its own. Each name comes from the documentation given next to it. Addresses not in this list or in the project list are shown as addresses.</p>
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
                    <Link href={`/roots/${address}`} className="mono">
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
