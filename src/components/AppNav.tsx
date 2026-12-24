"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "./Emblem";
import { IconClose, IconMenu, IconSearch } from "./icons";
import { MenuList, useMenu } from "./NavMenu";
import { OfficialRow } from "./Official";
import { SearchBox } from "./SearchBox";
import { isOpen, SECTIONS } from "./sections";
import styles from "./AppNav.module.css";

/** The column itself. Rendered without a marked page while the path is not known yet. */
export function SideBarList({ pathname = "" }: { pathname?: string }) {
  return (
    <aside className={styles.side}>
      <Link href="/" className={styles.brand} aria-label="Agate home">
        <Wordmark size={27} />
      </Link>
      <nav aria-label="Main">
        <ul>
          {SECTIONS.map(({ href, label, Icon }) => (
            <li key={href}>
              <Link href={href} aria-current={isOpen(pathname, href) ? "page" : undefined}>
                <Icon size={18} />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <OfficialRow className={styles.official} />
      <p className={styles.note}>Read-only. Agate never asks for a wallet connection, a signature or a transfer.</p>
    </aside>
  );
}

export function SideBar() {
  return <SideBarList pathname={usePathname()} />;
}

/** The row above the content: the search field, and on a narrow screen the brand and the menu. */
export function AppBar() {
  const pathname = usePathname();
  const { open, toggle } = useMenu(pathname);

  return (
    <header className={[styles.bar, open ? styles.open : ""].join(" ")}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <div className={styles.barInner}>
        <Link href="/" className={styles.barBrand} aria-label="Agate home">
          <Wordmark size={24} />
        </Link>
        <div className={styles.search}>
          <SearchBox variant="nav" shortcut />
        </div>
        <Link href="/roots" className={styles.round} aria-label="Search an address">
          <IconSearch size={18} />
        </Link>
        <button type="button" className={styles.round} aria-expanded={open} aria-controls="app-menu" onClick={toggle}>
          <span className="visually-hidden">{open ? "Close menu" : "Open menu"}</span>
          {open ? <IconClose size={18} /> : <IconMenu size={18} />}
        </button>
      </div>
      <div id="app-menu" className={styles.menu} inert={!open}>
        <MenuList pathname={pathname} />
      </div>
    </header>
  );
}

/** The same row as it is prerendered, with the brand alone. */
export function AppBarShell() {
  return (
    <header className={styles.bar}>
      <div className={styles.barInner}>
        <Link href="/" className={styles.barBrand} aria-label="Agate home">
          <Wordmark size={24} />
        </Link>
      </div>
    </header>
  );
}
