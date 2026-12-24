import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { officialPlaces } from "@/lib/registry/official";
import { SITE_DESCRIPTION, siteOrigin } from "@/lib/site";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"], display: "swap" });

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
  twitter: { card: "summary_large_image", site: officialPlaces().x.value ?? undefined, title: TITLE, description: SITE_DESCRIPTION },
};

export const viewport: Viewport = {
  themeColor: "#131211",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={geist.variable}>
      <body>{children}</body>
    </html>
  );
}
