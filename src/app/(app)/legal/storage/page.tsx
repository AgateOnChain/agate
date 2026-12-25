import type { Metadata } from "next";
import Link from "next/link";
import { Updated } from "@/components/legal/Draft";
import { StoragePreferences } from "@/components/legal/StoragePreferences";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";

export const metadata: Metadata = {
  title: "Storage preferences",
  description: "See and clear what Agate keeps in this browser, and switch recent searches off. Agate sets no cookies.",
};

export default function Page() {
  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Storage preferences</h1>
        <p className="t-lead">Agate sets no cookies. It keeps up to four entries in this browser&apos;s local storage, and this page shows and clears them.</p>
        <Updated />
      </header>

      <section aria-labelledby="here-title" className={sheet.section}>
        <h2 id="here-title" className={`${sheet.title} ${sheet.bare}`}>
          In this browser
        </h2>
        <StoragePreferences />
      </section>

      <section aria-labelledby="know-title" className={sheet.section}>
        <h2 id="know-title" className={sheet.title}>
          Good to know
        </h2>
        <div className={sheet.prose}>
          <ul>
            <li>
              Recent searches, the watchlist and your choice stay in this browser. They are not sent to Agate&apos;s server, and they do not follow you to another browser or device.
            </li>
            <li>
              The game&apos;s entry stays here too, until you enter its ranking. Then your name, your runs and your key are sent to it. <Link href="/legal/privacy#game">What the ranking keeps</Link>
            </li>
            <li>There is nothing to accept or decline. Agate uses no cookies, no analytics and no advertising, so this page has no consent banner to manage.</li>
            <li>Clearing your browser&apos;s site data for Agate removes the same entries.</li>
            <li>
              <Link href="/legal/privacy">The privacy page</Link> describes what a request reveals, which no setting on this page changes.
            </li>
          </ul>
        </div>
      </section>
    </article>
  );
}
