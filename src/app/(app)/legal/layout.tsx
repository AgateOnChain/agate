import { Suspense } from "react";
import styles from "@/components/Reading.module.css";
import { SideNav, SideNavList, type SideLink } from "@/components/SideNav";

const LINKS: SideLink[] = [
  { href: "/legal", label: "Overview" },
  { href: "/legal/terms", label: "Terms of use" },
  { href: "/legal/privacy", label: "Privacy" },
  { href: "/legal/storage", label: "Storage preferences" },
  { href: "/legal/disclaimer", label: "Disclaimer" },
];

export default function Layout({ children }: LayoutProps<"/legal">) {
  return (
    <div className={`page ${styles.reading}`}>
      <Suspense fallback={<SideNavList label="Legal pages" links={LINKS} />}>
        <SideNav label="Legal pages" links={LINKS} />
      </Suspense>
      <div className={styles.body}>{children}</div>
    </div>
  );
}
