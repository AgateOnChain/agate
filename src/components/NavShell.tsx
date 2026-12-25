import Link from "next/link";
import { Wordmark } from "./Emblem";
import { OfficialRow } from "./Official";
import styles from "./Nav.module.css";

const LINKS = [
  { href: "/roots", label: "Roots" },
  { href: "/projects", label: "Projects" },
  { href: "/treasury", label: "Treasury" },
  { href: "/play", label: "Play" },
  { href: "/docs", label: "Docs" },
];

export function NavLinks() {
  return (
    <>
      <nav aria-label="Main" className={styles.links}>
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href}>
            {l.label}
          </Link>
        ))}
      </nav>
      <OfficialRow className={styles.official} />
      <div className={styles.actions}>
        <Link className="btn btn-quiet" href="/roots">
          Open the explorer
        </Link>
      </div>
    </>
  );
}

/**
 * The navigation as it is prerendered: brand and links, without the parts
 * that depend on the current path. The interactive navigation replaces it.
 */
export function NavShell() {
  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand} aria-label="Agate home">
          <Wordmark size={27} />
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}
