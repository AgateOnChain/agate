import { IconBook, IconFlame, IconGraph, IconStar, IconVault } from "./icons";

/** The parts of the site, in the order every navigation lists them. */
export const SECTIONS = [
  { href: "/roots", label: "Roots", note: "Follow transfers from any address", Icon: IconGraph },
  { href: "/projects", label: "Projects", note: "The ten tokens trading hottest this hour", Icon: IconFlame },
  { href: "/treasury", label: "Treasury", note: "Agate's own fees, their split and every burn", Icon: IconVault },
  { href: "/watchlist", label: "Watchlist", note: "Addresses you saved in this browser", Icon: IconStar },
  { href: "/docs", label: "Docs", note: "Method, data sources and limits", Icon: IconBook },
] as const;

export const isOpen = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");
