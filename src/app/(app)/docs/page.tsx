import type { Metadata } from "next";
import Link from "next/link";
import reading from "@/components/Reading.module.css";
import sheet from "@/components/Sheet.module.css";
import { LOOKUPS_LABEL, OPEN_LOOKUPS } from "@/lib/private/mode";

export const metadata: Metadata = {
  title: "Docs",
  description: "How Agate reads Solana, what every figure is based on and where its knowledge ends.",
};

const PAGES: { href: string; name: string; text: string }[] = [
  {
    href: "/docs/private-lookups",
    name: LOOKUPS_LABEL,
    text: OPEN_LOOKUPS
      ? "What Agate's server sees when you look something up, what it keeps, and how to check it."
      : "How Agate answers without learning what you looked up, what that does not hide, and how to check it.",
  },
  { href: "/docs/methodology", name: "Methodology", text: "How a transaction becomes a line in the network, and what Agate will not conclude from it." },
  { href: "/docs/data-sources", name: "Data sources", text: "Which servers the data comes from, how fresh it is and which limits apply." },
  { href: "/docs/faq", name: "FAQ", text: "Short answers on wallets, missing transfers, prices and the token." },
];

const STATEMENTS: { term: string; text: string; example: string }[] = [
  {
    term: "Read from the chain",
    text: "A finalized instruction or a field of an account. Anyone can check it against the transaction or the address.",
    example: "A transfer of 4.32 SOL. The address that can mint a token.",
  },
  {
    term: "Derived",
    text: "Arithmetic on what was read. The page says how the figure is calculated and what it is a share of.",
    example: "A share of the total supply. What a burn cost in SOL.",
  },
  {
    term: "Stated by someone",
    text: "Something a project says about itself. Agate quotes it with its source and does not vouch for it.",
    example: "The role of a wallet. How a project says it splits its fees.",
  },
];

export default function Page() {
  return (
    <article>
      <header className={reading.top}>
        <h1 className="t-section">Docs</h1>
        <p className="t-lead">How Agate reads Solana, what every figure is based on and where its knowledge ends.</p>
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

      <section aria-labelledby="kinds-title" className={sheet.section}>
        <h2 id="kinds-title" className={sheet.title}>
          Three kinds of statement
        </h2>
        <dl className={`${sheet.shows} ${sheet.three}`}>
          {STATEMENTS.map((s) => (
            <div key={s.term}>
              <dt>{s.term}</dt>
              <dd>{s.text}</dd>
              <dd className={reading.example}>{s.example}</dd>
            </div>
          ))}
        </dl>
        <p className={sheet.note}>
          Every figure on Agate is one of these three, and the page says which. Agate does not say who controls an address, why a transfer happened or whether a token is worth buying.
        </p>
      </section>
    </article>
  );
}
