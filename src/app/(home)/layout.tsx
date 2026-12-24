import { Suspense } from "react";
import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import { NavShell } from "@/components/NavShell";

/** The home page: a bar across the top, and the full width below it. */
export default function Layout({ children }: LayoutProps<"/">) {
  return (
    <>
      {/* The navigation reads the current path, which is only known at request time. */}
      <Suspense fallback={<NavShell />}>
        <Nav />
      </Suspense>
      <main id="main">{children}</main>
      <Footer />
    </>
  );
}
