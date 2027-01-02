import type { Metadata } from "next";
import { Suspense } from "react";
import { AppBar, AppBarShell, SideBar, SideBarList } from "@/components/AppNav";
import { Footer } from "@/components/Footer";
import { NothingOpen } from "@/components/NothingOpen";
import styles from "@/components/AppNav.module.css";

export const metadata: Metadata = { title: "Page not found" };

/** An address on this site that leads nowhere. The same frame as every page, with the search field to go on from. */
export default function NotFound() {
  return (
    <div className={styles.app}>
      <Suspense fallback={<SideBarList />}>
        <SideBar />
      </Suspense>
      <div className={styles.column}>
        <Suspense fallback={<AppBarShell />}>
          <AppBar />
        </Suspense>
        <main id="main" className={styles.main}>
          <NothingOpen title="There is nothing at this address." text="The link may be old or cut off. To look at a token, a wallet or a transaction, paste its address here." />
        </main>
        <Footer compact />
      </div>
    </div>
  );
}
