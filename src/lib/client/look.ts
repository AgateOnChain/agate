"use client";

import { useRouter } from "next/navigation";
import { useCallback, useSyncExternalStore } from "react";

/** Sent when Agate changes the part behind the # itself. The browser announces only its own changes. */
const MOVED = "agate:moved";

function onMove(call: () => void) {
  for (const name of ["popstate", "hashchange", MOVED]) window.addEventListener(name, call);
  return () => {
    for (const name of ["popstate", "hashchange", MOVED]) window.removeEventListener(name, call);
  };
}

/**
 * What is looked up on this page, read from behind the #. Null while that is not known: in the prerendered
 * page, and for the moment in which the page is already drawn and the address bar still shows the last one.
 */
export function useLookedUp(path: string): string | null {
  return useSyncExternalStore(
    onMove,
    () => (window.location.pathname === path ? window.location.hash.slice(1) : null),
    () => null,
  );
}

/** Opens a link that stays on this page and only changes what stands behind the #. False when it leads elsewhere. */
export function openHere(href: string): boolean {
  const to = new URL(href, window.location.href);
  if (!to.hash || to.origin !== window.location.origin || to.pathname !== window.location.pathname) return false;
  if (to.hash !== window.location.hash) window.history.pushState(null, "", to.pathname + to.hash);
  window.scrollTo(0, 0);
  window.dispatchEvent(new Event(MOVED));
  return true;
}

/** Opens a page of Agate from code, as `Link` does from a click. */
export function useOpen() {
  const router = useRouter();
  return useCallback((href: string) => void (openHere(href) || router.push(href)), [router]);
}
