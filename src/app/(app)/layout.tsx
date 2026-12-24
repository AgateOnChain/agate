import { Suspense } from "react";
import { AppBar, AppBarShell, SideBar, SideBarList } from "@/components/AppNav";
import { Footer } from "@/components/Footer";
import styles from "@/components/AppNav.module.css";

/** Every page but the home page: the sections in a column on the left, the search field above the content. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.app}>
      {/* The navigation reads the current path, which is only known at request time. */}
      <Suspense fallback={<SideBarList />}>
        <SideBar />
      </Suspense>
      <div className={styles.column}>
        <Suspense fallback={<AppBarShell />}>
          <AppBar />
        </Suspense>
        <main id="main" className={styles.main}>
          {children}
        </main>
        <Footer compact />
      </div>
    </div>
  );
}
