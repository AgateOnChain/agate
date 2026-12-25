import "server-only";
import type { Place, RoundInfo } from "@/lib/play/api";
import type { Hit, Level } from "@/lib/play/score";
import { totalOf } from "@/lib/play/score";
import { contestFrom, roundAt, type Round } from "@/lib/play/rounds";
import { SONGS, type SongId } from "@/lib/play/songs";
import type { Command, Store } from "./store";

/*
 * What a contest adds to the ranking:
 *
 *   play:contest         when the first round began and what a round is worth. Nothing here happens without it.
 *   play:prizes          what each round was worth when it began, so that nobody can lower it on the way
 *   play:paid            the rounds whose prize was sent
 *   play:round:<n>       who has how many points in a round
 *   play:round:<n>:best  each player's points by song
 *   play:round:<n>:hits  the level and hits of those runs, for someone to look at before the prize is sent
 *
 * The lists of a round are forgotten two weeks after the last run in it.
 */
const CONTEST = "play:contest";
const PRIZES = "play:prizes";
const PAID = "play:paid";
const KEEP_SECONDS = 14 * 86_400;
/** How many rounds that are over a visitor sees. */
const PAST = 5;
/** Every round that may still be kept: two weeks, and the one that runs. */
const KEPT = 9;

export const roundKey = (n: number) => `play:round:${n}`;

export interface Running extends Round {
  prize: string;
}

export async function roundNow(store: Store, now: number): Promise<Running | null> {
  const contest = contestFrom((await store.run(["GET", CONTEST]))[0]);
  const round = contest && roundAt(contest, now);
  if (!round) return null;
  const [, prize] = await store.run(["HSETNX", PRIZES, round.number, contest.prize], ["HGET", PRIZES, round.number]);
  return { ...round, prize: String(prize) };
}

/** What stands beside the ranking of a round: its prize, its end and who won the ones before. */
export async function aboutRound(store: Store, round: Running): Promise<RoundInfo> {
  const past = Array.from({ length: PAST }, (_, i) => round.number - 1 - i).filter((n) => n > 0);
  const winners: RoundInfo["winners"] = [];
  if (past.length) {
    const [prizes, paid, ...firsts] = (await store.run(["HMGET", PRIZES, ...past], ["HMGET", PAID, ...past], ...past.map((n): Command => ["ZRANGE", roundKey(n), 0, 0, "REV", "WITHSCORES"]))) as [
      (string | null)[],
      (string | null)[],
      ...string[][],
    ];
    const led = past.flatMap((number, i) => (firsts[i].length ? [{ number, prize: prizes[i] ?? "", paid: paid[i] !== null, player: firsts[i][0], points: Number(firsts[i][1]) }] : []));
    const [names] = led.length ? ((await store.run(["HMGET", "play:names", ...led.map((w) => w.player)])) as [(string | null)[]]) : [[]];
    led.forEach(({ number, points, prize, paid }, i) => {
      const name = names[i];
      if (name) winners.push({ number, name, points, prize, paid });
    });
  }
  return { number: round.number, ends: round.ends, prize: round.prize, winners };
}

/** Counts a run in the round that is on when it is handed in. */
export async function countInRound(store: Store, round: Running, player: string, song: SongId, run: { level: Level; hits: Hit[]; points: number }): Promise<Place> {
  const key = roundKey(round.number);
  const fields = SONGS.map((s) => `${player}:${s.id}`);
  const [held] = (await store.run(["HMGET", `${key}:best`, ...fields])) as [(string | null)[]];
  const best = held.map((x) => Number(x ?? 0));
  const at = SONGS.findIndex((s) => s.id === song);
  const better = run.points > best[at];
  best[at] = Math.max(best[at], run.points);
  const total = totalOf(best);
  await store.run(
    ["ZADD", key, "GT", total, player],
    ...(better
      ? ([
          ["HSET", `${key}:best`, fields[at], run.points],
          ["HSET", `${key}:hits`, fields[at], JSON.stringify({ level: run.level, hits: run.hits })],
        ] as Command[])
      : []),
    ...[key, `${key}:best`, `${key}:hits`].map((k): Command => ["EXPIRE", k, KEEP_SECONDS]),
  );
  const [points, rank] = await store.run(["ZSCORE", key, player], ["ZREVRANK", key, player]);
  return { points: Number(points), place: Number(rank) + 1 };
}

/** Takes a player out of every round that is still kept. */
export function removalFromRounds(player: string, round: Round | null): Command[] {
  if (!round) return [];
  const fields = SONGS.map((s) => `${player}:${s.id}`);
  return Array.from({ length: KEPT }, (_, i) => round.number - i)
    .filter((n) => n > 0)
    .flatMap((n): Command[] => [
      ["ZREM", roundKey(n), player],
      ["HDEL", `${roundKey(n)}:best`, ...fields],
      ["HDEL", `${roundKey(n)}:hits`, ...fields],
    ]);
}
