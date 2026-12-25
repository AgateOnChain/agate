import type { Board } from "./score";

/** What the ranking answers. Names and points are public, everything else a player leaves is not. */

export interface BoardResponse {
  /** False on a copy of Agate that has no place to keep a ranking. */
  open: boolean;
  board: Board;
  /** How many players are on this board. */
  players: number;
  rows: { name: string; points: number }[];
  /** Only with the ranking of a round. */
  round?: RoundInfo;
}

export interface RoundInfo {
  number: number;
  /** Milliseconds since 1970. */
  ends: number;
  prize: string;
  /** Who led the rounds before when they ended, the latest first. */
  winners: { number: number; name: string; points: number; prize: string; paid: boolean }[];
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
  /** In the round that is on. */
  round?: Place;
}

export interface PlayerResponse {
  name: string;
  /** The payout address, shortened. Null when none is set. */
  payout: { chain: Chain; short: string } | null;
}

export type Chain = "Bitcoin" | "Solana";
