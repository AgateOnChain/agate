"use client";

import { useSyncExternalStore } from "react";
import { getGame, onStorage, type SavedGame } from "@/lib/client/storage";

const NOTHING: SavedGame = { best: {}, late: 0 };
let cache: { raw: string; game: SavedGame } = { raw: "", game: NOTHING };

function snapshot(): SavedGame {
  const game = getGame();
  const raw = JSON.stringify(game);
  if (raw !== cache.raw) cache = { raw, game };
  return cache.game;
}

/** What this browser keeps of the game, always as it is stored. */
export const useGame = () => useSyncExternalStore(onStorage, snapshot, () => NOTHING);
