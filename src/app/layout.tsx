import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Inter } from "next/font/google";
import { Suspense } from "react";
import { Footer } from "@/components/Footer";
import { Nav } from "@/components/Nav";
import { NavShell } from "@/components/NavShell";
import { SITE_DESCRIPTION, siteOrigin } from "@/lib/site";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  axes: ["opsz"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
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
    <html lang="en" className={`${inter.variable} ${plexMono.variable}`}>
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
