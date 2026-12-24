"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "./Emblem";
import { IconClose, IconMenu } from "./icons";
import { MenuList, useMenu } from "./NavMenu";
import { NavLinks } from "./NavShell";
import styles from "./Nav.module.css";

/** The bar across the top of the home page. */
export function Nav() {
  const pathname = usePathname();
  const { open, toggle } = useMenu(pathname);

  return (
    <header className={[styles.header, open ? styles.open : ""].join(" ")}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <div className={styles.bar}>
        <Link href="/" className={styles.brand} aria-label="Agate home">
          <Wordmark size={27} />
        </Link>
        <NavLinks />
        <button type="button" className={styles.toggle} aria-expanded={open} aria-controls="nav-menu" onClick={toggle}>
          <span className="visually-hidden">{open ? "Close menu" : "Open menu"}</span>
          {open ? <IconClose size={18} /> : <IconMenu size={18} />}
        </button>
      </div>
      <div id="nav-menu" className={styles.menu} inert={!open}>
        <MenuList pathname={pathname} />
      </div>
    </header>
  );
}
