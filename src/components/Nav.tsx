"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "./Emblem";
import { IconClose, IconMenu, IconSearch } from "./icons";
import { SearchBox } from "./SearchBox";
import styles from "./Nav.module.css";

const LINKS = [
  { href: "/roots", label: "Roots", note: "Follow transfers from any address" },
  { href: "/treasury", label: "Treasury", note: "Agate's own fees, their split and every burn" },
  { href: "/projects", label: "Projects", note: "Listed tokens and the wallets they publish" },
  { href: "/docs", label: "Docs", note: "Method, data sources and limits" },
];

export function Nav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    // Close the menu when the route changes.
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");

  return (
    <header className={styles.header}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <div className={["paper", styles.capsule, open ? styles.open : ""].join(" ")}>
        <div className={styles.bar}>
          <Link href="/" className={styles.brand} aria-label="Agate home">
            <Wordmark size={23} />
          </Link>
          <nav aria-label="Main" className={styles.links}>
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} aria-current={isActive(l.href) ? "page" : undefined}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className={styles.search}>
            <SearchBox variant="nav" shortcut />
          </div>
          <Link href="/roots" className={styles.searchLink} aria-label="Search an address">
            <IconSearch size={17} />
          </Link>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            aria-controls="nav-menu"
            onClick={() => setOpen((v) => !v)}
          >
            <span className="visually-hidden">{open ? "Close menu" : "Open menu"}</span>
            {open ? <IconClose size={17} /> : <IconMenu size={17} />}
          </button>
        </div>
        <div id="nav-menu" className={styles.menu} inert={!open}>
          <div className={styles.menuInner}>
            <nav aria-label="Main, mobile">
              {LINKS.map((l) => (
                <Link key={l.href} href={l.href} aria-current={isActive(l.href) ? "page" : undefined}>
                  <span>{l.label}</span>
                  <small>{l.note}</small>
                </Link>
              ))}
            </nav>
          </div>
        </div>
      </div>
    </header>
  );
}
