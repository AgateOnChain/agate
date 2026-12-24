import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Suspense } from "react";
import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import { NavShell } from "@/components/NavShell";
import { SITE_DESCRIPTION, siteOrigin } from "@/lib/site";
import "./globals.css";

/** For every system without San Francisco. Not preloaded: a device that has its own typeface never fetches this one. */
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  axes: ["opsz"],
  display: "swap",
  preload: false,
});

const TITLE = "Agate | Follow the roots of on-chain value";

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin()),
  title: {
    default: TITLE,
    template: "%s | Agate",
  },
  description: SITE_DESCRIPTION,
  applicationName: "Agate",
  // The picture for both comes from opengraph-image.jpg next to this file.
  openGraph: { type: "website", siteName: "Agate", locale: "en", title: TITLE, description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: SITE_DESCRIPTION },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        {/* The navigation reads the current path, which is only known at request time. */}
        <Suspense fallback={<NavShell />}>
          <Nav />
        </Suspense>
        <main id="main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
