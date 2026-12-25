import type { Board } from "./score";

/** What the ranking answers. Names and points are public, everything else a player leaves is not. */

export interface BoardResponse {
  /** False on a copy of Agate that has no place to keep a ranking. */
  open: boolean;
  board: Board;
  /** How many players are on this board. */
  players: number;
  rows: { name: string; points: number }[];
}

export interface Place {
  points: number;
  /** 1 is the first. */
  place: number;
}

export interface ScoreResponse {
  name: string;
  /** Given once, to a new player. Whoever has it can change or delete the entry. */
  key?: string;
  /** What the server worked out for this run. */
  points: number;
  best: Place;
  total: Place;
}

export interface PlayerResponse {
  name: string;
  /** The payout address, shortened. Null when none is set. */
  payout: { chain: Chain; short: string } | null;
}

export type Chain = "Bitcoin" | "Solana";
