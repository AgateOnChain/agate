import type { Metadata } from "next";
import Link from "next/link";
import { DraftNotice, OpenPoints, Updated } from "@/components/legal/Draft";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { hostingProvider, OPEN_LEGAL_POINTS } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What reaches Agate's server when you use it, what is sent to data providers, what stays in your browser and what Agate does not collect.",
};

const CONTENTS: [string, string][] = [
  ["short", "In short"],
  ["who", "Who is responsible"],
  ["request", "What reaches the server"],
  ["limit", "The request limit"],
  ["providers", "What is sent to data providers"],
  ["cache", "The shared cache"],
  ["browser", "What stays in your browser"],
  ["not", "What Agate does not do"],
  ["chain", "Public blockchain data"],
  ["links", "Links to other sites"],
  ["choices", "Your choices and rights"],
  ["open", "Still open"],
];

export default function Page() {
  const host = hostingProvider();

  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Privacy</h1>
        <p className="t-lead">What reaches the server when you use Agate, what is sent to data providers, what stays in your browser and what Agate does not collect.</p>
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
          <li>An address you look up is sent to Agate&apos;s server, and from there to a Solana RPC provider.</li>
          <li>
            Market data is fetched by Agate&apos;s server. The request for the list of trending tokens is the same for every visitor. The request for a token&apos;s price history contains that token&apos;s address.
            Neither says anything about you.
          </li>
          <li>Recent searches and your watchlist are kept in your own browser, not on the server.</li>
        </ul>

        <h2 id="who">Who is responsible</h2>
        <p>
          The operator&apos;s name, postal address and contact are not published yet. They have to be added before this text is complete. Until then this page names no contact for privacy requests, because none has been set
          up.
        </p>

        <h2 id="request">What reaches the server</h2>
        <p>As with every website, the server receives your IP address, the address of the page you ask for, the type and language of your browser, and the time of the request.</p>
        <p>
          <strong>The address of a page can contain what you look up.</strong> A Solana address or a transaction signature is part of the address of its page, so it is part of the request.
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
          Agate&apos;s own code writes no access log. When a request to a data provider fails, the server writes the error to its log. Such an entry can contain the Solana address that was looked up. It does not contain your
          IP address.
        </p>
        <p>Your browser may load a linked page in advance so that it opens faster. The server then receives a request for a page you have not opened.</p>

        <h2 id="limit">The request limit</h2>
        <p>
          To keep the service usable for everyone, the server counts requests per IP address for one minute at a time. The count is held in the server&apos;s memory only. It is never written to a disk or a database. Once the
          minute is over the count no longer applies, and it is deleted from memory as the server handles later requests or when the server stops.
        </p>

        <h2 id="providers">What is sent to data providers</h2>
        <p>
          To show an address, Agate&apos;s server asks a Solana RPC provider about it. The provider receives the address or signature and sees Agate&apos;s server as the sender. It does not receive your IP address or anything
          about your browser. <Link href="/docs/data-sources#providers">The data sources page</Link> lists the providers this deployment uses.
        </p>
        <p>
          The list of trending tokens comes from GeckoTerminal, a market data service. Agate&apos;s server fetches it and shares one copy among all visitors for a few minutes. The request contains no address you looked up,
          no IP address and nothing else about you, and GeckoTerminal sees Agate&apos;s server as the sender.
        </p>
        <p>
          A token&apos;s price history comes from the same service. When the price section of a token&apos;s page comes near your screen, Agate&apos;s server asks GeckoTerminal for that token&apos;s pools and for the
          price history of one of them. GeckoTerminal receives the token&apos;s address and the pool&apos;s address and sees Agate&apos;s server as the sender. It does not receive your IP address or anything about your
          browser. One answer is shared among all visitors for five minutes. <Link href="/docs/data-sources#market">The data sources page</Link> describes what is read.
        </p>

        <h2 id="cache">The shared cache</h2>
        <p>
          An answer about an address consists of public chain data. The hosting network can keep such an answer for a limited time, at most four hours, and give it to the next visitor who asks for the same address. It
          can keep the list of trending tokens and a token&apos;s price history, which are market data, for at most twenty minutes. A stored answer says nothing about who asked.
        </p>

        <h2 id="browser">What stays in your browser</h2>
        <p>Agate uses your browser&apos;s local storage for three things:</p>
        <ul>
          <li>the last eight addresses or transactions you opened from the search field,</li>
          <li>your watchlist of up to 100 addresses,</li>
          <li>your choice whether recent searches are remembered.</li>
        </ul>
        <p>
          None of this is sent to the server as a list. What you type into the search field also stays in your browser until you open a result. When you open the watchlist, your browser asks the server about each address on
          it, the same way as if you had opened each one yourself. <Link href="/legal/storage">Storage preferences</Link> shows what is stored and clears it.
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
            No profiles. Agate does not connect Solana addresses to people, and its own code keeps no record of which visitor looked up which address. The host&apos;s logs described above are the only place where an IP
            address and a requested page can appear together.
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
          <li>You can use Agate in a private window. What it stores there is gone when you close the window.</li>
          <li>
            Depending on where you live, the law gives you rights over your personal data, such as access and deletion. Whom to send such a request to is part of the operator details that are not published yet.
          </li>
        </ul>

        <OpenPoints
          points={[
            OPEN_LEGAL_POINTS.operator,
            "The legal basis for each kind of processing described above.",
            "How long the host keeps its logs, and the agreements with the host, the RPC provider and the market data source.",
            "Whether data leaves the country or region of the operator, and on what basis.",
            "Whether remembering recent searches by default needs consent in advance.",
            OPEN_LEGAL_POINTS.review,
          ]}
        />
      </div>
    </article>
  );
}
