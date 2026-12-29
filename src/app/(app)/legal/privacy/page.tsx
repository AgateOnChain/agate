import type { Metadata } from "next";
import Link from "next/link";
import { DraftNotice, OpenPoints, Updated } from "@/components/legal/Draft";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { LOOKUPS_LABEL, OPEN_LOOKUPS } from "@/lib/private/mode";
import { hostingProvider, OPEN_LEGAL_POINTS, partnerOperator, runsItsPartner } from "@/lib/site";

const SUMMARY = OPEN_LOOKUPS
  ? "What reaches Agate when you use it, what it keeps, what stays in your browser and what Agate does not collect."
  : "What reaches Agate when you use it, what its partner learns, what stays in your browser and what Agate does not collect.";

export const metadata: Metadata = {
  title: "Privacy",
  description: SUMMARY,
};

const CONTENTS: [string, string][] = [
  ["short", "In short"],
  ["who", "Who is responsible"],
  ["request", "What reaches Agate"],
  ...(OPEN_LOOKUPS ? [] : ([["partner", "What the partner learns"]] as [string, string][])),
  ["limit", "The request limit"],
  ["providers", "What is sent to data providers"],
  ["cache", "Answers that are kept"],
  ["game", "The game and its ranking"],
  ["browser", "What stays in your browser"],
  ["not", "What Agate does not do"],
  ["chain", "Public blockchain data"],
  ["links", "Links to other sites"],
  ["choices", "Your choices and rights"],
  ["open", "Still open"],
];

/** Who reads Solana for this copy of Agate. */
const READER = OPEN_LOOKUPS ? "Agate's server" : "the partner";

export default function Page() {
  const host = hostingProvider();
  const operator = partnerOperator();

  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Privacy</h1>
        <p className="t-lead">{SUMMARY}</p>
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
        <h2 id="short">In short</h2>
        <ul>
          <li>Agate has no accounts and no sign-in, and it never connects to a wallet.</li>
          <li>Agate&apos;s code sets no cookies and loads no analytics, advertising or scripts from other companies.</li>
          <li>
            {OPEN_LOOKUPS
              ? "When you look something up, Agate's server sees your question while it answers. It does not write down who asked for what."
              : "Agate does not learn which address you look up. Your browser encrypts the question for a partner, Agate passes it on unread, and the partner answers it without being told who asked."}
          </li>
          <li>The list of trending tokens is asked for openly. The request is the same for every visitor and says nothing about you. The same goes for the project&apos;s newest commits on the home page.</li>
          <li>Recent searches and your watchlist are kept in your own browser, not on the server.</li>
          <li>
            The game is the one place where Agate keeps something about you, and only if you enter its ranking: a name you pick, your points and, if you want one, a payout address. None of it is tied to what you look up.
          </li>
        </ul>

        <h2 id="who">Who is responsible</h2>
        <p>
          The operator&apos;s name, postal address and contact are not published yet. They have to be added before this text is complete. Until then this page names no contact for privacy requests, because none has been set
          up.
        </p>

        <h2 id="request">What reaches Agate</h2>
        <p>As with every website, the server receives your IP address, the address of the page you ask for, the type and language of your browser, and the time of the request.</p>
        {OPEN_LOOKUPS ? (
          <p>
            <strong>What you look up arrives inside the request, not in its address.</strong> In the address bar it stands behind a #, and browsers do not send that part. Agate&apos;s server reads the question to answer it
            and so has your IP address and your question together for that moment. Its code writes neither into a log or a database.{" "}
            <Link href="/docs/private-lookups">{LOOKUPS_LABEL}</Link> describes the whole way.
          </p>
        ) : (
          <p>
            <strong>What you look up is not part of any of that.</strong> In the address bar it stands behind a #, and browsers do not send that part. The question itself arrives sealed, and Agate has no key that opens it.
            What Agate can tell is that a question was asked, when, and roughly how large the answer was.
          </p>
        )}
        <p>
          One exception: links from before 25 December 2026 have the address in the open part. If you follow such a link, the server receives the address with it and forwards you to the new page.
        </p>
        {host ? (
          <p>
            This deployment is hosted by {host}. The host processes these details to deliver the pages and can keep them in its own logs. How long it keeps them is decided by the host and still has to be confirmed for this
            text.
          </p>
        ) : (
          <p>No hosting provider is named for this copy of Agate, because it is not running on one that Agate recognizes.</p>
        )}
        <p>
          Agate&apos;s own code writes no access log. When {OPEN_LOOKUPS ? "a data provider" : "the partner"} cannot be reached, the server writes that to its log, without your IP address{OPEN_LOOKUPS ? " and without what you looked up" : ""}.
        </p>
        <p>Your browser may load a linked page in advance so that it opens faster. The server then receives a request for a page you have not opened.</p>

        {!OPEN_LOOKUPS && (
          <>
            <h2 id="partner">What the partner learns</h2>
            <p>
              The partner opens the question, so it learns the address or signature that was looked up and when. It sees Agate&apos;s server as the sender. It does not receive your IP address, anything about your browser or a mark
              by which two questions could be told to come from the same person. The code it runs writes no question into a log.
            </p>
            <p>
              {runsItsPartner() ? (
                <>Today Agate runs the partner itself, on a server of another host. Whoever may look at both servers could compare the times and guess who asked what.</>
              ) : operator ? (
                <>For this copy of Agate the partner is run by {operator}.</>
              ) : (
                <>This copy of Agate does not name who runs its partner. If that is the same party that runs Agate, that party could compare the times in both places and guess who asked what.</>
              )}{" "}
              <Link href="/docs/private-lookups">{LOOKUPS_LABEL}</Link> describes the whole way and what it does not hide.
            </p>
          </>
        )}

        <h2 id="limit">The request limit</h2>
        <p>
          To keep the service usable for everyone, the server counts requests per IP address for one minute at a time. The count is held in the server&apos;s memory only. It is never written to a disk or a database. Once the
          minute is over the count no longer applies, and it is deleted from memory as the server handles later requests or when the server stops.
        </p>

        <h2 id="providers">What is sent to data providers</h2>
        <p>
          To answer a question, {READER} asks a Solana RPC provider. The provider receives the address or signature and sees {OPEN_LOOKUPS ? "that server" : "the partner"} as the sender. It does not receive your IP address or anything about your browser.{" "}
          <Link href="/docs/data-sources#providers">The data sources page</Link> lists the providers in the order they are asked.
        </p>
        <p>
          The list of trending tokens comes from GeckoTerminal, a market data service. Agate&apos;s server fetches it and shares one copy among all visitors for a few minutes. The request contains no address you looked up,
          no IP address and nothing else about you.
        </p>
        <p>
          A token&apos;s price history comes from the same service. When the price section of a token&apos;s page comes near your screen, {READER} asks GeckoTerminal for that token&apos;s pools and for the price history of
          one of them. GeckoTerminal receives the token&apos;s address and the pool&apos;s address and nothing about you. One answer is shared among all visitors for five minutes.{" "}
          <Link href="/docs/data-sources#market">The data sources page</Link> describes what is read.
        </p>
        <p>
          The home page shows how many commits the project made on each day. Agate&apos;s server reads them from the project&apos;s public repository on GitHub and shares one copy among all visitors for ten minutes. GitHub
          learns nothing about you.
        </p>

        <h2 id="cache">Answers that are kept</h2>
        <p>
          {OPEN_LOOKUPS ? "Agate's server" : "The partner"} keeps an answer in its memory for a limited time, at most one hour, and gives it to whoever asks the same next. It consists of public chain data and says nothing about
          who asked. {OPEN_LOOKUPS ? "" : "Agate and its host keep no answers to private lookups. "}The host can keep the list of trending tokens for at most twenty minutes and the project&apos;s newest commits for at most forty.
        </p>

        <h2 id="game">The game and its ranking</h2>
        <p>
          You can play without giving anything. When a song starts, your browser asks Agate for a ticket and says which song and level it is for. The ticket is not stored. If you then pick a name to enter the ranking,
          Agate keeps this in a database until you delete it:
        </p>
        <ul>
          <li>the name you picked and your best points for each song, which everyone can see,</li>
          <li>the moments of your hits in your best runs, so that someone can check a run before a prize is paid,</li>
          <li>while there is a prize, also your points and hits in each round. They are deleted two weeks after the last run in that round,</li>
          <li>a payout address, only if you enter one. It is shown to nobody but the people who run Agate, and to you in short.</li>
        </ul>
        <p>
          Your IP address, the time you played and anything you looked up are not stored with it. To tell that a run is not handed in twice, a mark of it is kept for up to 90 days. The mark does not say who played.
        </p>
        <p>
          A Bitcoin or Solana address shows its whole history to anyone who knows it. With a payout address you tell the people who run Agate which address belongs to your player name, so use one you keep for this.
        </p>
        <p>
          There is no password. Your browser holds the key to your entry, and Agate knows only a fingerprint of that key. <Link href="/play">The game</Link> lets you change the name, remove the address and delete the whole
          entry at once.{host ? " The database is run by a provider that still has to be named in this text." : ""}
        </p>

        <h2 id="browser">What stays in your browser</h2>
        <p>Agate uses your browser&apos;s local storage for four things:</p>
        <ul>
          <li>the last eight addresses or transactions you opened from the search field,</li>
          <li>your watchlist of up to 100 addresses,</li>
          <li>your choice whether recent searches are remembered,</li>
          <li>your best runs in the game and, if you entered its ranking, your player name and the key to your entry.</li>
        </ul>
        <p>
          The first three are not sent to the server as a list. The name and the key go to Agate when you hand in a run or change your entry. What you type into the search field also stays in your browser until you open a result. When you open the watchlist, your browser asks about each address on
          it with a {OPEN_LOOKUPS ? "" : "sealed "}question of its own. <Link href="/legal/storage">Storage preferences</Link> shows what is stored and clears it.
        </p>
        <p>Recent searches are remembered unless you switch that off. Whether this needs your consent in advance is one of the open points below.</p>

        <h2 id="not">What Agate does not do</h2>
        <ul>
          <li>No analytics, no advertising, no tracking pixels and no fingerprinting.</li>
          <li>
            No scripts, fonts or images from other servers. The fonts come from the same server as the pages, and the pages are delivered with a policy that forbids your browser to load from or send data to any other
            server.
          </li>
          <li>No token images and no metadata files. A token&apos;s creator cannot make your browser contact a server of their choice.</li>
          <li>
            No profiles. Agate does not connect Solana addresses to people, and no record of it says which visitor looked up which address. The one address it can tie to a name is the payout address a player enters for the
            game.
          </li>
        </ul>

        <h2 id="chain">Public blockchain data</h2>
        <p>
          Solana addresses, balances and transactions are public and stay on the chain permanently. Agate displays them on request and cannot change or remove them. It keeps no database of chain data: a page is read from
          the chain when someone opens it.
        </p>

        <h2 id="links">Links to other sites</h2>
        <p>
          Links to explorers such as Solscan and to project websites lead to services Agate does not run. They receive your request when you follow a link, and their own privacy terms apply. They are not told which Agate
          page you came from.
        </p>

        <h2 id="choices">Your choices and rights</h2>
        <ul>
          <li>
            You can clear everything Agate stored in your browser and switch recent searches off in <Link href="/legal/storage">storage preferences</Link>.
          </li>
          <li>
            You can delete your entry in the ranking of <Link href="/play">the game</Link>, with everything that belongs to it.
          </li>
          <li>You can use Agate in a private window. What it stores there is gone when you close the window.</li>
          <li>
            Depending on where you live, the law gives you rights over your personal data, such as access and deletion. Whom to send such a request to is part of the operator details that are not published yet.
          </li>
        </ul>

        <OpenPoints
          points={[
            OPEN_LEGAL_POINTS.operator,
            "The legal basis for each kind of processing described above.",
            `How long the host keeps its logs, and the agreements with the host,${OPEN_LOOKUPS ? "" : " the partner,"} the RPC provider, the market data source and the database of the game.`,
            "Whether data leaves the country or region of the operator, and on what basis.",
            "Whether remembering recent searches by default needs consent in advance.",
            OPEN_LEGAL_POINTS.review,
          ]}
        />
      </div>
    </article>
  );
}
