import Link from "next/link";
import { WORDMARK } from "@/lib/agate/wordmark";
import { LOOKUPS_LABEL } from "@/lib/private/mode";
import { officialPlaces } from "@/lib/registry/official";
import { Wordmark } from "./Emblem";
import styles from "./Footer.module.css";

/** GitHub, X and the contract address. What does not exist yet stands there without a link. */
const OFFICIAL = Object.values(officialPlaces()).map(({ name, href }) => ({
  href: href ?? "",
  label: name,
  external: href?.startsWith("https:"),
  soon: !href,
}));

const COLUMNS: { title: string; links: { href: string; label: string; external?: boolean; soon?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/roots", label: "Roots explorer" },
      { href: "/treasury", label: "Treasury" },
      { href: "/projects", label: "Projects" },
      { href: "/play", label: "Play" },
      { href: "/watchlist", label: "Watchlist" },
    ],
  },
  {
    title: "Resources",
    links: [
      { href: "/docs", label: "Docs" },
      { href: "/docs/private-lookups", label: LOOKUPS_LABEL },
      { href: "/docs/methodology", label: "Methodology" },
      { href: "/docs/data-sources", label: "Data sources" },
      { href: "/docs/faq", label: "FAQ" },
      { href: "/brand", label: "Brand" },
    ],
  },
  {
    title: "Official",
    links: OFFICIAL,
  },
  {
    title: "Legal",
    links: [
      { href: "/legal/terms", label: "Terms of use" },
      { href: "/legal/privacy", label: "Privacy" },
      { href: "/legal/storage", label: "Storage preferences" },
      { href: "/legal/disclaimer", label: "Disclaimer" },
    ],
  },
];

// From the top of the capital to the lowest point of the g, so nothing but the letters takes room.
const NAME_BOX = `0 ${-WORDMARK.capHeight} ${WORDMARK.width} ${WORDMARK.capHeight + WORDMARK.descent}`;

/** `compact` is the footer next to the side column: no gap above it, because the content brings its own. */
export function Footer({ compact = false }: { compact?: boolean }) {
  return (
    <footer className={[styles.footer, compact ? styles.compact : ""].join(" ").trim()}>
      <div className={`page ${styles.inner}`}>
        <div className={styles.about}>
          <Wordmark size={27} />
          <p>
            Agate reads public Solana data. It shows observed transfers, not ownership, and nothing here is financial advice.
          </p>
        </div>
        <div className={styles.columns}>
          {COLUMNS.map((c) => (
            <nav key={c.title} aria-label={c.title}>
              <h2>{c.title}</h2>
              <ul>
                {c.links.map((l) => (
                  <li key={l.label}>
                    {l.soon ? (
                      <span className={styles.soon}>
                        {l.label} <em>coming soon</em>
                      </span>
                    ) : l.external ? (
                      <a href={l.href} target="_blank" rel="noopener noreferrer">
                        {l.label}
                      </a>
                    ) : (
                      <Link href={l.href}>{l.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>
      <div className={`page ${styles.base}`}>
        <p>Preview build. Read-only: Agate never asks for a signature or a transfer.</p>
        <p>Not affiliated with or endorsed by any project shown.</p>
      </div>
      <div className={`page ${styles.name}`} aria-hidden="true">
        <svg viewBox={NAME_BOX} focusable="false">
          <path d={WORDMARK.d} fill="currentColor" />
        </svg>
      </div>
    </footer>
  );
}
