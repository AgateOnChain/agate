import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION } from "@/lib/site";

/** What a browser needs to keep Agate on a home screen. The icons are built by `npm run brand`. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Agate",
    short_name: "Agate",
    description: SITE_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: "#fbe6cd",
    theme_color: "#fbe6cd",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
