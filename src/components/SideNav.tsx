"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./Reading.module.css";

export interface SideLink {
  href: string;
  label: string;
}

/** The list itself. Rendered without a marked page while the path is not known yet. */
export function SideNavList({ label, links, current }: { label: string; links: readonly SideLink[]; current?: string }) {
  return (
    <nav aria-label={label} className={styles.side}>
      <h2>{label}</h2>
      <ul>
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} aria-current={current === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Pages of one section, with the open one marked. Reads the path, so it sits inside Suspense. */
export function SideNav({ label, links }: { label: string; links: readonly SideLink[] }) {
  const pathname = usePathname();
  return <SideNavList label={label} links={links} current={pathname} />;
}
