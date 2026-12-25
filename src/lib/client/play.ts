"use client";

import type { BoardResponse, PlayerResponse, ScoreResponse } from "@/lib/play/api";
import type { Board, Hit, Level } from "@/lib/play/score";
import type { SongId } from "@/lib/play/songs";
import type { ApiError } from "@/lib/solana/types";
import { ApiFailure } from "./api";

/*
 * What the game asks Agate for. These requests are open, unlike a lookup: they carry a run, a name or a
 * payout address, and never anything the visitor looked up.
 */

async function ask<T>(path: string, method: "GET" | "POST" | "DELETE", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/play/${path}`, {
      method,
      // The browser's own copy may be older than the run that was just handed in.
      cache: "no-store",
      headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiFailure({ code: "PROVIDER_ERROR", message: "The connection to Agate was interrupted. Check your network and try again." });
  }
  const answer = await res.json().catch(() => null);
  if (res.ok && answer) return answer as T;
  throw new ApiFailure((answer as ApiError | null)?.error ?? { code: "PROVIDER_ERROR", message: `The request failed with status ${res.status}.` });
}

export const readBoard = (board: Board) => ask<BoardResponse>(`board?board=${board}`, "GET");
export const startRun = (song: SongId, level: Level) => ask<{ run: string }>("run", "POST", { song, level }).then((r) => r.run);
export const handIn = (input: { run: string; hits: Hit[]; key?: string; name?: string }) => ask<ScoreResponse>("score", "POST", input);
export const changePlayer = (input: { key: string; name?: string; payout?: string }) => ask<PlayerResponse>("player", "POST", input);
export const deletePlayer = (key: string) => ask<{ deleted: true }>("player", "DELETE", { key });

export const messageOf = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong. Try again.");
