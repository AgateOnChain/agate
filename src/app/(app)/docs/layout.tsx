import { Suspense } from "react";
import styles from "@/components/Reading.module.css";
import { SideNav, SideNavList, type SideLink } from "@/components/SideNav";

const LINKS: SideLink[] = [
  { href: "/docs", label: "Overview" },
  { href: "/docs/private-lookups", label: "Private lookups" },
  { href: "/docs/methodology", label: "Methodology" },
  { href: "/docs/data-sources", label: "Data sources" },
  { href: "/docs/faq", label: "FAQ" },
];

export default function Layout({ children }: LayoutProps<"/docs">) {
  return (
    <div className={`page ${styles.reading}`}>
      <Suspense fallback={<SideNavList label="Docs" links={LINKS} />}>
        <SideNav label="Docs" links={LINKS} />
      </Suspense>
      <div className={styles.body}>{children}</div>
    </div>
  );
}
