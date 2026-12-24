import Link from "next/link";
import { Wordmark } from "./Emblem";
import styles from "./Footer.module.css";

const COLUMNS: { title: string; links: { href: string; label: string; external?: boolean; soon?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/roots", label: "Roots explorer" },
      { href: "/treasury", label: "Treasury" },
      { href: "/projects", label: "Projects" },
      { href: "/watchlist", label: "Watchlist" },
    ],
  },
  {
    title: "Resources",
    links: [
      { href: "/docs", label: "Docs" },
      { href: "/docs/methodology", label: "Methodology" },
      { href: "/docs/data-sources", label: "Data sources" },
      { href: "/docs/faq", label: "FAQ" },
      { href: "/brand", label: "Brand" },
    ],
  },
  {
    title: "Community",
    links: [
      { href: "#", label: "X", soon: true },
    ],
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
                        {l.label} <em>not live yet</em>
                      </span>
                    ) : l.external ? (
                      <a href={l.href} target="_blank" rel="noreferrer">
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
    </footer>
  );
}
