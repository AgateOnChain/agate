"use client";

import { useSyncExternalStore } from "react";

/** True while the media query matches. False on the server and for the first paint. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (fn) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", fn);
      return () => mq.removeEventListener("change", fn);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** A screen too narrow for the picture and its details side by side. */
export const useCompact = () => useMedia("(max-width: 760px)");

/** The reader asked their system for less motion. */
export const useReducedMotion = () => useMedia("(prefers-reduced-motion: reduce)");
