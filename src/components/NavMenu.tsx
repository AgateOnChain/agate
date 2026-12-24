"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OfficialRow } from "./Official";
import { isOpen, SECTIONS } from "./sections";
import styles from "./NavMenu.module.css";

/** Whether the menu of a narrow screen is open. It closes on Escape and when the page changes. */
export function useMenu(pathname: string): { open: boolean; toggle: () => void } {
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return { open, toggle: () => setOpen((v) => !v) };
}

export function MenuList({ pathname }: { pathname: string }) {
  return (
    <div className={styles.inner}>
      <nav aria-label="Main, mobile" className={styles.list}>
        {SECTIONS.map(({ href, label, note, Icon }) => (
          <Link key={href} href={href} aria-current={isOpen(pathname, href) ? "page" : undefined}>
            <Icon size={20} />
            <span>
              {label}
              <small>{note}</small>
            </span>
          </Link>
        ))}
      </nav>
      <OfficialRow className={styles.official} />
    </div>
  );
}
