/*
 * The ranking of the game, for the people who run Agate: who leads, how evenly they hit and where a prize would go.
 *
 *   npm run ranking                 the first ten over all songs
 *   npm run ranking -- remove Name  takes a player out, with everything they left
 *   npm run ranking -- round        who led the last round, how they hit and where the prize goes
 *   npm run ranking -- prize 0.2 SOL  sets what the rounds from the next one on are worth. The first time, it starts the contest.
 *   npm run ranking -- paid 3       marks the prize of round 3 as sent
 *   npm run ranking -- stop         ends the contest
 */
import { foldName } from "../src/lib/play/name";
import { SONGS } from "../src/lib/play/songs";
import { hitsKey, PLACES, readBoard, removal, type KeptRun } from "../src/lib/server/play/ranking";
import { removalFromRounds, roundKey, roundNow } from "../src/lib/server/play/rounds";
import { contestFrom, isPrize } from "../src/lib/play/rounds";
import { store, type Command } from "../src/lib/server/play/store";

// Never the stand-in in memory: this is about the real ranking.
(process.env as Record<string, string | undefined>).NODE_ENV = "production";
const db = store();
if (!db) {
  console.error("Set KV_REST_API_URL and KV_REST_API_TOKEN, for example in .env.local.");
  process.exit(1);
}

const playerOf = async (name: string) => (await db.run(["HGET", "play:taken", foldName(name)]))[0] as string | null;
/** How many marks of each song someone hit, and how evenly. */
function tell(runs: unknown[]) {
  runs.forEach((run, k) => {
    if (typeof run !== "string") return;
    const { level, hits } = JSON.parse(run) as KeptRun;
    const late = hits.map((h) => h[1]);
    const mean = late.reduce((a, b) => a + b, 0) / late.length;
    const spread = Math.sqrt(late.reduce((a, b) => a + (b - mean) ** 2, 0) / late.length);
    console.log(`     ${SONGS[k].name}, ${level}: ${late.length} hits, spread ${spread.toFixed(1)} ms`);
  });
}

const [what, ...words] = process.argv.slice(2);

if (what === "remove") {
  const name = words.join(" ");
  const player = await playerOf(name);
  if (!player) throw new Error(`Nobody plays as ${name}.`);
  await db.run(...removal(player, name), ...removalFromRounds(player, await roundNow(db, Date.now())));
  console.log(`${name} is out of the ranking.`);
} else if (what === "prize") {
  const prize = words.join(" ");
  if (!isPrize(prize)) throw new Error('Write the prize like "0.2 SOL".');
  const [held] = await db.run(["GET", "play:contest"]);
  const start = contestFrom(held)?.start ?? Date.now();
  await db.run(["SET", "play:contest", JSON.stringify({ start, prize })]);
  console.log(held ? `From the next round on: ${prize}.` : `The contest runs. The first round is worth ${prize}.`);
} else if (what === "paid") {
  await db.run(["HSET", "play:paid", Number(words[0]), "1"]);
  console.log(`Round ${Number(words[0])} is marked as paid.`);
} else if (what === "stop") {
  await db.run(["DEL", "play:contest"]);
  console.log("The contest is over.");
} else if (what === "round") {
  const round = await roundNow(db, Date.now());
  const number = (round?.number ?? 0) - 1;
  if (number < 1) throw new Error("No round is over yet.");
  const [[player, points], prize, paid] = (await db.run(["ZRANGE", roundKey(number), 0, 0, "REV", "WITHSCORES"], ["HGET", "play:prizes", number], ["HGET", "play:paid", number])) as [string[], string, string | null];
  if (!player) throw new Error(`Nobody played in round ${number}.`);
  const [name, payout, ...runs] = await db.run(["HGET", "play:names", player], ["HGET", "play:payouts", player], ...SONGS.map((s): Command => ["HGET", `${roundKey(number)}:hits`, `${player}:${s.id}`]));
  console.log(`Round ${number}: ${name}, ${Number(points).toLocaleString("en-US")} points, ${prize}, ${paid ? "paid" : "not paid yet"}, ${payout ?? "no payout address"}`);
  tell(runs);
} else {
  const { players, rows } = await readBoard(db, "all");
  console.log(`${players} players. The spread is how unevenly someone hits: hands lie above 8 ms, a program often below.\n`);
  for (const [i, row] of rows.slice(0, Math.min(10, PLACES)).entries()) {
    const player = (await playerOf(row.name))!;
    const [payout, ...runs] = await db.run(["HGET", "play:payouts", player], ...SONGS.map((s): Command => ["HGET", hitsKey(s.id), player]));
    console.log(`${i + 1}. ${row.name}, ${row.points.toLocaleString("en-US")} points, ${payout ?? "no payout address"}`);
    tell(runs);
  }
}
