import Link from "next/link";
import { Wordmark } from "./Emblem";
import styles from "./Nav.module.css";

const LINKS = [
  { href: "/roots", label: "Roots" },
  { href: "/treasury", label: "Treasury" },
  { href: "/projects", label: "Projects" },
  { href: "/docs", label: "Docs" },
];

/**
 * The navigation as it is prerendered: brand and links, without the parts
 * that depend on the current path. The interactive navigation replaces it.
 */
export function NavShell() {
  return (
    <header className={styles.header}>
      <div className={`paper ${styles.capsule}`}>
        <div className={styles.bar}>
          <Link href="/" className={styles.brand} aria-label="Agate home">
            <Wordmark size={23} />
          </Link>
          <nav aria-label="Main" className={styles.links}>
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href}>
                {l.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </header>
  );
}
