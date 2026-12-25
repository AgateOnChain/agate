import type { Metadata } from "next";
import Link from "next/link";
import reading from "@/components/Reading.module.css";
import { SealedExample } from "@/components/Sealed";
import sheet from "@/components/Sheet.module.css";
import { LOOKUPS_LABEL, OPEN_LOOKUPS } from "@/lib/private/mode";
import { fingerprint } from "@/lib/private/suite";
import { partnerOperator, runsItsPartner } from "@/lib/site";
import { OpenLookups } from "./OpenLookups";

export const metadata: Metadata = {
  title: LOOKUPS_LABEL,
  description: OPEN_LOOKUPS
    ? "What Agate's server sees when you look something up, what it keeps, what it does not hide and how to check it."
    : "How Agate answers a lookup without learning what was looked up: who sees which half, what it does not hide and how to check it.",
};

const CONTENTS: [string, string][] = [
  ["how", "How a lookup travels"],
  ["who", "Who sees what"],
  ["not", "What it does not hide"],
  ["partner", "Who the partner is"],
  ["check", "Check it yourself"],
];

const SEEN: { what: string; agate: string; partner: string; node: string }[] = [
  { what: "Your IP address and your browser", agate: "Yes", partner: "No", node: "No" },
  { what: "The address or transaction you look up", agate: "No", partner: "Yes", node: "Yes" },
  { what: "The answer", agate: "No", partner: "Yes", node: "Yes" },
  { what: "That someone asked, and when", agate: "Yes", partner: "Yes", node: "Yes" },
  { what: "Recent searches and your watchlist as a list", agate: "No", partner: "No", node: "No" },
];

async function keyFingerprint(): Promise<string | null> {
  "use cache";
  const key = process.env.NEXT_PUBLIC_PARTNER_KEY;
  return key ? fingerprint(key) : null;
}

export default function Page() {
  return OPEN_LOOKUPS ? <OpenLookups /> : <PrivateLookups />;
}

async function PrivateLookups() {
  const operator = partnerOperator();
  const print = await keyFingerprint();

  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Private lookups</h1>
        <p className="t-lead">Agate answers a lookup without learning what was looked up. No single server gets to see both you and the wallet.</p>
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
        <h2 id="how">How a lookup travels</h2>
        <ol>
          <li>Your browser puts the question into a sealed envelope. It is encrypted for a partner, and Agate has no key that opens it.</li>
          <li>Agate receives the envelope from you and passes it on. It adds nothing about you.</li>
          <li>The partner opens it, reads the answer from Solana and seals that too. It only knows that Agate sent it something.</li>
          <li>Agate hands the sealed answer back, and your browser opens it.</li>
        </ol>
        <p>
          This is an open internet standard called{" "}
          <a href="https://www.rfc-editor.org/rfc/rfc9458" target="_blank" rel="noopener noreferrer">
            Oblivious HTTP
          </a>
          . Every envelope is filled up to one of three sizes, so its length does not tell one wallet from another. Here is a question about one address, sealed by your browser just now and sent to no one:
        </p>
        <SealedExample question="/api/account/11111111111111111111111111111111" />
        <p>
          The address of a page would give the lookup away as well, so Agate puts what you look up behind a # in the address bar. Browsers keep that part to themselves. The server is asked for the same page whichever wallet
          you open.
        </p>

        <h2 id="who">Who sees what</h2>
        <div className={sheet.table} role="region" aria-label="Who sees which part of a lookup" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">What</th>
                <th scope="col">Agate</th>
                <th scope="col">The partner</th>
                <th scope="col">The Solana node</th>
              </tr>
            </thead>
            <tbody>
              {SEEN.map((s) => (
                <tr key={s.what}>
                  <td>{s.what}</td>
                  <td>{s.agate}</td>
                  <td>{s.partner}</td>
                  <td>{s.node}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>The list of trending tokens is the one thing that is asked openly. The question is the same for every visitor and says nothing about you.</p>

        <h2 id="not">What it does not hide</h2>
        <ul>
          <li>
            <strong>What a wallet does.</strong> Everything on Solana is public. Agate hides that you looked, not what was there to see.
          </li>
          <li>
            <strong>When you asked.</strong> Both sides see the time. Someone who had the records of both could compare them and guess which question was yours. That is why the partner should be run by someone other than Agate.
          </li>
          <li>
            <strong>What kind of page is open.</strong> Agate can tell a transaction page from an address page, how many questions were asked and roughly how large the answers were.
          </li>
          <li>
            <strong>Links that lead away.</strong> When you open an address on another explorer, that explorer learns it from you directly.
          </li>
          <li>
            <strong>Old links.</strong> Links from before 25 December 2026 have the address in the open part. Agate still forwards them to the new page, and sees the address when it does.
          </li>
          <li>
            <strong>Your own browser.</strong> Its history keeps the pages you opened, and Agate keeps recent searches in it unless you <Link href="/legal/storage">switch that off</Link>.
          </li>
          <li>
            <strong>A changed Agate.</strong> The encryption runs in a page that Agate delivers, so you rely on that page being the published one. A key that was stolen from the partner would open questions that somebody had
            recorded until the key is replaced.
          </li>
        </ul>

        <h2 id="partner">Who the partner is</h2>
        {runsItsPartner() ? (
          <>
            <p>
              Today Agate runs both halves itself, on servers of two different hosts. Neither server gets both halves of a search, and the published code writes no question into a log. If one of them is broken into or its
              records are read, there is no name next to a wallet.
            </p>
            <p>It does not protect you from Agate itself: whoever may look at both servers could compare the times and guess who asked what. That ends when somebody else runs the partner.</p>
          </>
        ) : operator ? (
          <p>For this copy of Agate the partner is run by {operator}. It runs the published code, which writes no question into a log.</p>
        ) : (
          <p>
            This copy of Agate does not name who runs its partner. If it is the same party that runs Agate, the split still protects you when one of the two servers is broken into or its logs are read. It does not protect you
            from that party itself.
          </p>
        )}
        {print && (
          <p>
            The partner&apos;s public key has the fingerprint <span className="exact">{print}</span>. The partner shows the same fingerprint at its own address.
          </p>
        )}

        <h2 id="check">Check it yourself</h2>
        <ol>
          <li>Open the developer tools of your browser and choose the network view.</li>
          <li>Look up any wallet.</li>
          <li>
            Search the recorded requests for its address. You will find requests to <code>/ask</code> with sealed content, and the address in none of them.
          </li>
        </ol>
        <p>The note &quot;What Agate saw&quot; at the foot of every address shows the last envelope your browser sent.</p>
      </div>
    </article>
  );
}
