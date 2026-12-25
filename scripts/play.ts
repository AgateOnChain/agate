/*
 * The ranking of the game, for the people who run Agate: who leads, how evenly they hit and where a prize would go.
 *
 *   npm run ranking                 the first ten over all songs
 *   npm run ranking -- remove Name  takes a player out, with everything they left
 */
import { foldName } from "../src/lib/play/name";
import { SONGS } from "../src/lib/play/songs";
import { hitsKey, PLACES, readBoard, removal, type KeptRun } from "../src/lib/server/play/ranking";
import { store, type Command } from "../src/lib/server/play/store";

// Never the stand-in in memory: this is about the real ranking.
(process.env as Record<string, string | undefined>).NODE_ENV = "production";
const db = store();
if (!db) {
  console.error("Set KV_REST_API_URL and KV_REST_API_TOKEN, for example in .env.local.");
  process.exit(1);
}

const playerOf = async (name: string) => (await db.run(["HGET", "play:taken", foldName(name)]))[0] as string | null;
const [what, ...words] = process.argv.slice(2);

if (what === "remove") {
  const name = words.join(" ");
  const player = await playerOf(name);
  if (!player) throw new Error(`Nobody plays as ${name}.`);
  await db.run(...removal(player, name));
  console.log(`${name} is out of the ranking.`);
} else {
  const { players, rows } = await readBoard(db, "all");
  console.log(`${players} players. The spread is how unevenly someone hits: hands lie above 8 ms, a program often below.\n`);
  for (const [i, row] of rows.slice(0, Math.min(10, PLACES)).entries()) {
    const player = (await playerOf(row.name))!;
    const [payout, ...runs] = await db.run(["HGET", "play:payouts", player], ...SONGS.map((s): Command => ["HGET", hitsKey(s.id), player]));
    console.log(`${i + 1}. ${row.name}, ${row.points.toLocaleString("en-US")} points, ${payout ?? "no payout address"}`);
    runs.forEach((run, k) => {
      if (typeof run !== "string") return;
      const { level, hits } = JSON.parse(run) as KeptRun;
      const late = hits.map((h) => h[1]);
      const mean = late.reduce((a, b) => a + b, 0) / late.length;
      const spread = Math.sqrt(late.reduce((a, b) => a + (b - mean) ** 2, 0) / late.length);
      console.log(`     ${SONGS[k].name}, ${level}: ${late.length} hits, spread ${spread.toFixed(1)} ms`);
    });
  }
}
