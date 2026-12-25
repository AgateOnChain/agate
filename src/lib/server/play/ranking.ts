import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { BoardResponse, Place, PlayerResponse, ScoreResponse } from "@/lib/play/api";
import { checkName, foldName } from "@/lib/play/name";
import { resultOf, totalOf, type Board, type Hit, type Level } from "@/lib/play/score";
import { SONGS, type SongId } from "@/lib/play/songs";
import { chainOf } from "./address";
import { checkRun, fingerprint, readTicket } from "./run";
import type { Command, Store } from "./store";

/*
 * What is kept, all of it given by the player or worked out from a run:
 *
 *   play:board:<board>  who has how many points, one list per song and "all" for the totals
 *   play:names          the name of each player
 *   play:taken          which player has a name
 *   play:payouts        where a prize would go, only for players who set an address. Never answered to anyone in full.
 *   play:hits:<song>    the level and hits of each player's best run, for someone to look at before a prize is paid
 *   play:used:<...>     tickets and runs that were already counted, forgotten after a while
 *
 * No connection address, no time and nothing about a lookup is written here.
 */
const boardKey = (b: Board) => `play:board:${b}`;
export const hitsKey = (s: SongId) => `play:hits:${s}`;
/** What is kept of a best run. */
export interface KeptRun {
  level: Level;
  hits: Hit[];
}
const NAMES = "play:names";
const TAKEN = "play:taken";
const PAYOUTS = "play:payouts";

/** How many places a ranking shows. */
export const PLACES = 50;

/** Something the player can put right. The text is shown as it is. */
export class PlayError extends Error {
  constructor(
    message: string,
    readonly code: "INVALID_INPUT" | "NOT_FOUND" = "INVALID_INPUT",
  ) {
    super(message);
  }
}

/** A player's key stays in their browser. Here it is only known by its hash. */
const playerOf = (key: string) => createHash("sha256").update(key).digest("hex").slice(0, 24);
const isKey = (x: unknown): x is string => typeof x === "string" && /^[\w-]{32}$/.test(x);

export async function readBoard(store: Store, board: Board): Promise<BoardResponse> {
  const [list, players] = (await store.run(["ZRANGE", boardKey(board), 0, PLACES - 1, "REV", "WITHSCORES"], ["ZCARD", boardKey(board)])) as [string[], number];
  const ids = list.filter((_, i) => i % 2 === 0);
  const [names] = ids.length ? ((await store.run(["HMGET", NAMES, ...ids])) as [(string | null)[]]) : [[]];
  const rows = ids.flatMap((_, i) => (names[i] ? [{ name: names[i], points: Number(list[i * 2 + 1]) }] : []));
  return { open: true, board, players, rows };
}

/** Takes a name for a player and lets go of the one they had. */
async function takeName(store: Store, player: string, raw: unknown, had: string | null): Promise<string> {
  const checked = checkName(raw);
  if ("problem" in checked) throw new PlayError(checked.problem);
  const { name } = checked;
  if (name === had) return name;
  const folded = foldName(name);
  const [, owner] = await store.run(["HSETNX", TAKEN, folded, player], ["HGET", TAKEN, folded]);
  if (owner !== player) throw new PlayError("Someone already plays under this name. Pick another one.");
  await store.run(["HSET", NAMES, player, name], ...(had && foldName(had) !== folded ? ([["HDEL", TAKEN, foldName(had)]] as Command[]) : []));
  return name;
}

export async function handIn(store: Store, input: { run?: unknown; hits?: unknown; key?: unknown; name?: unknown }, now = Date.now()): Promise<ScoreResponse> {
  const ticket = readTicket(input.run, store.secret);
  if (!ticket) throw new PlayError("This run could not be read. Play it again.");
  const run = checkRun(ticket, input.hits, now);
  if ("problem" in run) throw new PlayError(run.problem);
  const { stage, level } = ticket;
  const board = ticket.song.id;

  // The name comes first: with a taken one the run is still good for another try.
  const known = isKey(input.key) ? input.key : null;
  const key = known ?? randomBytes(24).toString("base64url");
  const player = playerOf(key);
  const had = known ? ((await store.run(["HGET", NAMES, player]))[0] as string | null) : null;
  const name = had ?? (await takeName(store, player, input.name, null));

  const [fresh] = await store.run(["SET", `play:used:${ticket.id}`, "1", "NX", "EX", 3600]);
  if (!fresh) throw new PlayError("This run was already counted.");
  const [own] = await store.run(["SET", `play:used:${fingerprint(stage, run.hits)}`, "1", "NX", "EX", 90 * 86_400]);
  if (!own) throw new PlayError("Exactly this run was already played, so it does not count again.");

  const { points } = resultOf(run.marks, run.hits, level);
  const [before] = await store.run(["ZSCORE", boardKey(board), player]);
  await store.run(["ZADD", boardKey(board), "GT", points, player], ...(points > Number(before ?? -1) ? ([["HSET", hitsKey(board), player, JSON.stringify({ level, hits: run.hits } satisfies KeptRun)]] as Command[]) : []));

  const scores = await store.run(...SONGS.map((s): Command => ["ZSCORE", boardKey(s.id), player]));
  const total = totalOf(scores.map((s) => Number(s ?? 0)));
  await store.run(["ZADD", boardKey("all"), "GT", total, player]);
  return { name, ...(known ? {} : { key }), points, best: await placeOf(store, board, player), total: await placeOf(store, "all", player) };
}

async function placeOf(store: Store, board: Board, player: string): Promise<Place> {
  const [points, rank] = await store.run(["ZSCORE", boardKey(board), player], ["ZREVRANK", boardKey(board), player]);
  return { points: Number(points ?? 0), place: Number(rank ?? 0) + 1 };
}

const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

async function known(store: Store, key: unknown): Promise<{ player: string; name: string }> {
  const player = isKey(key) ? playerOf(key) : null;
  const name = player ? ((await store.run(["HGET", NAMES, player]))[0] as string | null) : null;
  if (!player || !name) throw new PlayError("This browser has no entry in the ranking.", "NOT_FOUND");
  return { player, name };
}

/** Changes what a player asks to change. An empty address removes the one that was set. */
export async function changePlayer(store: Store, input: { key?: unknown; name?: unknown; payout?: unknown }): Promise<PlayerResponse> {
  const { player, name: had } = await known(store, input.key);
  let payout: string | null = null;
  if (input.payout !== undefined) {
    const address = typeof input.payout === "string" ? input.payout.trim() : "";
    if (address && !chainOf(address)) throw new PlayError("This is not a complete Bitcoin or Solana address. Copy it again from your wallet.");
    payout = address || null;
  }
  const name = input.name === undefined ? had : await takeName(store, player, input.name, had);
  if (input.payout !== undefined) await store.run(payout ? ["HSET", PAYOUTS, player, payout] : ["HDEL", PAYOUTS, player]);
  else payout = (await store.run(["HGET", PAYOUTS, player]))[0] as string | null;
  return { name, payout: payout ? { chain: chainOf(payout)!, short: short(payout) } : null };
}

/** Removes everything a player left. */
export async function deletePlayer(store: Store, key: unknown): Promise<void> {
  const { player, name } = await known(store, key);
  await store.run(...removal(player, name));
}

export const removal = (player: string, name: string): Command[] => [
  ["ZREM", boardKey("all"), player],
  ...SONGS.flatMap((s): Command[] => [
    ["ZREM", boardKey(s.id), player],
    ["HDEL", hitsKey(s.id), player],
  ]),
  ["HDEL", PAYOUTS, player],
  ["HDEL", TAKEN, foldName(name)],
  ["HDEL", NAMES, player],
];
