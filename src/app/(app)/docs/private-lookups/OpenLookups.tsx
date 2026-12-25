import Link from "next/link";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";

const CONTENTS: [string, string][] = [
  ["how", "How a search is answered"],
  ["who", "Who sees what"],
  ["kept", "What is kept"],
  ["not", "What this does not hide"],
  ["next", "What is built for later"],
  ["check", "Check it yourself"],
];

const SEEN: { what: string; agate: string; node: string }[] = [
  { what: "Your IP address and your browser", agate: "Yes", node: "No" },
  { what: "The address or transaction you look up", agate: "Yes", node: "Yes" },
  { what: "The answer", agate: "Yes", node: "Yes" },
  { what: "Recent searches and your watchlist as a list", agate: "No", node: "No" },
];

/** The page for a copy of Agate that answers lookups itself. It says plainly that such a copy sees both sides. */
export function OpenLookups() {
  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Your searches</h1>
        <p className="t-lead">What Agate&apos;s server sees when you look something up, what it keeps and what it does not hide.</p>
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
        <h2 id="how">How a search is answered</h2>
        <ol>
          <li>Your browser sends the question to Agate&apos;s server over an encrypted connection, as with any https page.</li>
          <li>The server reads the answer from a Solana node. The node sees the server as the sender and learns nothing about you.</li>
          <li>The answer goes back to your browser, which draws the page from it.</li>
        </ol>
        <p>
          The address of a page would give a search away to everyone who can read a list of visited pages, so Agate puts what you look up behind a # in the address bar. Browsers keep that part to themselves. The server is
          asked for the same page whichever wallet you open, and the question itself follows inside the request.
        </p>

        <h2 id="who">Who sees what</h2>
        <div className={sheet.table} role="region" aria-label="Who sees which part of a search" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">What</th>
                <th scope="col">Agate&apos;s server</th>
                <th scope="col">The Solana node</th>
              </tr>
            </thead>
            <tbody>
              {SEEN.map((s) => (
                <tr key={s.what}>
                  <td>{s.what}</td>
                  <td>{s.agate}</td>
                  <td>{s.node}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 id="kept">What is kept</h2>
        <ul>
          <li>
            <strong>The answer, for a while.</strong> It stays in the server&apos;s memory for at most one hour and goes to whoever asks the same next. It is public chain data and says nothing about who asked.
          </li>
          <li>
            <strong>A count, for a minute.</strong> The server counts requests per IP address so that one visitor cannot use it up for everyone. The count does not say what was asked.
          </li>
          <li>
            <strong>No list of searches.</strong> Agate&apos;s code writes neither your IP address nor what you look up into a log or a database.
          </li>
        </ul>

        <h2 id="not">What this does not hide</h2>
        <ul>
          <li>
            <strong>Your search from Agate.</strong> While it answers, the server has your connection and your question together. You rely on it running the published code.
          </li>
          <li>
            <strong>That you were here.</strong> The host of this site can keep its own records of requests, with IP address and time. The question is not part of the address they show.
          </li>
          <li>
            <strong>Links that lead away.</strong> When you open an address on another explorer, that explorer learns it from you directly.
          </li>
          <li>
            <strong>Old links.</strong> Links from before 25 December 2026 have the address in the open part. Agate still forwards them to the new page, and the host sees the address when it does.
          </li>
          <li>
            <strong>Your own browser.</strong> Its history keeps the pages you opened, and Agate keeps recent searches in it unless you <Link href="/legal/storage">switch that off</Link>.
          </li>
        </ul>

        <h2 id="next">What is built for later</h2>
        <p>
          Agate can also split a search between two servers: your browser seals the question, one server sees who asks, the other sees what is asked, and neither sees both. That way is finished and part of the published
          code. It needs a second server away from this one, and until there is one, this copy does not claim it.
        </p>

        <h2 id="check">Check it yourself</h2>
        <ol>
          <li>Open the developer tools of your browser and choose the network view.</li>
          <li>Look up any wallet.</li>
          <li>
            You will find requests to <code>/ask</code>. The wallet stands inside them and in the address of none.
          </li>
        </ol>
      </div>
    </article>
  );
}
