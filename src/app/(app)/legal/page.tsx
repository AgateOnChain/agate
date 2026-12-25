import type { Metadata } from "next";
import Link from "next/link";
import { DraftNotice } from "@/components/legal/Draft";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { OPEN_LOOKUPS } from "@/lib/private/mode";
import { OPEN_LEGAL_POINTS } from "@/lib/site";

export const metadata: Metadata = {
  title: "Legal",
  description: "Terms of use, privacy, storage preferences and disclaimer for Agate. Drafts that are not yet reviewed.",
};

const PAGES: { href: string; name: string; text: string }[] = [
  { href: "/legal/terms", name: "Terms of use", text: "What you may do with the site and what it does not promise." },
  { href: "/legal/privacy", name: "Privacy", text: OPEN_LOOKUPS ? "What reaches Agate, what it keeps and what it does not collect." : "What reaches Agate, what its partner learns and what Agate does not collect." },
  { href: "/legal/storage", name: "Storage preferences", text: "See and clear what Agate keeps in this browser, and switch recent searches off." },
  { href: "/legal/disclaimer", name: "Disclaimer", text: "No financial advice, no claims about ownership, no guarantee of completeness." },
];

export default function Page() {
  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Legal</h1>
        <p className="t-lead">The rules for using Agate and what happens to your data. These texts are drafts.</p>
        <DraftNotice />
      </header>

      <section aria-labelledby="pages-title" className={sheet.section}>
        <h2 id="pages-title" className={`${sheet.title} ${sheet.bare}`}>
          Pages
        </h2>
        <ul className={sheet.links}>
          {PAGES.map((p) => (
            <li key={p.href}>
              <Link href={p.href}>
                <strong>{p.name}</strong>
                <span>{p.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="open-title" className={sheet.section}>
        <h2 id="open-title" className={sheet.title}>
          Still open for all of them
        </h2>
        <div className={sheet.prose}>
          <ul>
            {Object.values(OPEN_LEGAL_POINTS).map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p>Until these are settled, there is no contact for legal or privacy requests, and none is made up here.</p>
        </div>
      </section>
    </article>
  );
}
