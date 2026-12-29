import { lay } from "@/components/play/run";
import { beforeEach, describe, expect, it } from "vitest";
import { checkName, foldName } from "@/lib/play/name";
import { chartOf, clearAt, CLOSEST, gradeOf, isBoard, layersOf, LEVELS, lockedBy, MOST_POINTS, reachOf, resultOf, RULES, stageOf, totalOf, type Hit, type Level } from "@/lib/play/score";
import { lengthOf, secondsAt, SONGS, songOf, type Song } from "@/lib/play/songs";
import { chainOf } from "@/lib/server/play/address";
import { changePlayer, deletePlayer, handIn, PlayError, readBoard } from "@/lib/server/play/ranking";
import { roundNow } from "@/lib/server/play/rounds";
import { contestFrom, isPrize, roundAt } from "@/lib/play/rounds";
import { checkRun, readTicket, ticketFor } from "@/lib/server/play/run";
import { memoryStore, type Store } from "@/lib/server/play/store";

const song = (id: string) => songOf(id)!;
const count = (s: Song, level: Level) => chartOf(s, level).marks.length;
let salt = 0;
/** A run as hands play it: a little early, a little late, never twice the same. */
const human = (s: Song, level: Level, spread = 30): Hit[] => {
  const seed = ++salt;
  return Array.from({ length: count(s, level) }, (_, i) => [i, Math.round(Math.sin(i * 12.9 + seed * 7.7) * spread)]);
};

describe("the songs", () => {
  it("have a chord for every bar and marks within reach of a hand", () => {
    for (const s of SONGS) {
      expect(s.chords.length * s.per, s.name).toBeGreaterThanOrEqual(s.beats - 1e-6);
      expect(lengthOf(s), s.name).toBeGreaterThan(25);
      expect(lengthOf(s), s.name).toBeLessThan(80);
      const easy = chartOf(s, "easy");
      for (let i = 1; i < easy.marks.length; i++) expect(easy.marks[i].at - easy.marks[i - 1].at, s.name).toBeGreaterThan(0.29);
      expect(easy.marks.length + easy.rest.length).toBe(s.notes.length);
    }
  });

  it("ask for more hits a second from level to level, and never for more than hands can do", () => {
    for (const s of SONGS) {
      const pace = LEVELS.map((level) => {
        const { song, marks } = chartOf(s, level);
        for (let i = 1; i < marks.length; i++) expect(marks[i].at - marks[i - 1].at, `${s.name} ${level} ${i}`).toBeGreaterThan(CLOSEST - 1e-6);
        expect(lengthOf(song)).toBeGreaterThan(20);
        return marks.length / lengthOf(song);
      });
      for (let i = 1; i < pace.length; i++) expect(pace[i], `${s.name} ${LEVELS[i]}`).toBeGreaterThan(pace[i - 1] * 1.04);
    }
  });

  it("have beats of sixteen signs a bar", () => {
    for (const s of SONGS) {
      const { groove } = s as Song;
      if (!groove) continue;
      expect([s.per, s.grid, s.beats % 4], s.name).toEqual([4, 1, 0]);
      for (const bar of [...groove.kick, ...groove.snare]) expect(bar, s.name).toMatch(/^[x.]{16}$/);
      for (const bar of groove.hat) expect(bar, s.name).toMatch(/^[xor.]{16}$/);
      for (const bar of groove.bass) expect(bar, s.name).toMatch(/^[x58/.]{16}$/);
    }
  });

  it("lay every mark on the stone, and never two that follow each other in one place", () => {
    for (const s of SONGS) {
      const spots = lay(chartOf(s, "expert").marks);
      spots.forEach((p, i) => {
        expect(Math.hypot(p.x, p.y), s.name).toBeLessThanOrEqual(300.01);
        if (i) expect(Math.hypot(p.x - spots[i - 1].x, p.y - spots[i - 1].y), `${s.name} ${i}`).toBeGreaterThan(20);
      });
    }
  });

  it("get faster all the way through when they are written that way", () => {
    const king = song("king");
    expect(secondsAt(king, 0)).toBe(0);
    expect(secondsAt(king, 1) - secondsAt(king, 0)).toBeGreaterThan(secondsAt(king, king.beats) - secondsAt(king, king.beats - 1));
  });
});

describe("the points", () => {
  it("are full for a perfect run and none for no hits", () => {
    const all: Hit[] = Array.from({ length: 50 }, (_, i) => [i, 0]);
    expect(resultOf(50, all, "expert")).toEqual({ points: MOST_POINTS, streak: 50, perfect: 50, close: 0, missed: 0, accuracy: 1 });
    expect(resultOf(50, [], "expert").points).toBe(0);
  });

  it("grow with the level", () => {
    const all: Hit[] = [[0, 0]];
    expect(LEVELS.map((l) => resultOf(1, all, l).points)).toEqual([250_000, 500_000, 750_000, 1_000_000]);
  });

  it("count how close a hit was and how long the row held", () => {
    const hits: Hit[] = [[0, 0], [1, 80], [3, -140], [4, 10]];
    const r = resultOf(5, hits, "hard");
    expect(r).toMatchObject({ perfect: 2, close: 2, missed: 1, streak: 2 });
    expect(r.points).toBe(Math.round((750_000 * (0.8 * 3.1 + 0.2 * 2)) / 5));
  });

  it("allow less from level to level", () => {
    expect(gradeOf(60, "hard")?.word).toBe("close");
    expect(gradeOf(60, "easy")?.word).toBe("perfect");
    expect(gradeOf(151, "hard")).toBeNull();
    expect(gradeOf(121, "expert")).toBeNull();
    expect(LEVELS.map(reachOf)).toEqual(LEVELS.map(reachOf).sort((a, b) => b - a));
    expect(gradeOf(-195, "easy")?.word).toBe("rough");
  });

  it("open the whole stone from 95 percent on", () => {
    expect([0, 0.5, 0.9499, 0.95, 1].map(layersOf)).toEqual([0, 41, 78, 79, 79]);
  });

  it("add up over the songs", () => {
    expect(totalOf([900_000, 0, 100])).toBe(900_100);
  });
});

describe("the levels", () => {
  it("open one after the other from Hard on", () => {
    const locks = (best: Parameters<typeof lockedBy>[0]) => LEVELS.map((l) => lockedBy(best, "ode", l));
    expect(locks({})).toEqual([null, null, "normal", "hard"]);
    expect(locks({ "ode-normal": clearAt("normal") - 1, "king-normal": RULES.normal.most })).toEqual([null, null, "normal", "hard"]);
    expect(locks({ "ode-normal": clearAt("normal") })).toEqual([null, null, null, "hard"]);
    expect(locks({ "ode-hard": clearAt("hard") })).toEqual([null, null, null, null]);
  });

  it("are only the ones there are", () => {
    expect(stageOf("ode", "hard")).toMatchObject({ level: "hard", stage: "ode-hard" });
    for (const [song, level] of [["ode", "full"], ["__proto__", "easy"], ["ode", "__proto__"], [null, null]]) expect(stageOf(song, level)).toBeNull();
    expect(["all", "ode", "ode-easy", "", null].map(isBoard)).toEqual([true, true, false, false, false]);
  });
});

describe("a player name", () => {
  it("is cleaned and compared without case, spaces and signs", () => {
    expect(checkName("  Stone   Cutter ")).toEqual({ name: "Stone Cutter" });
    expect(foldName("Stone_Cutter")).toBe(foldName("stone cutter"));
  });

  it("cannot pass for the project, advertise a site or carry markup", () => {
    for (const bad of ["", "a", "Agate", "Official-Agate", "admin", "claim-prize.com", "<b>me</b>", "a/b", "Аgate", "nineteen characters", "--", 42, null]) expect(checkName(bad), String(bad)).toHaveProperty("problem");
  });

  it("may be an ordinary word that a careless filter would refuse", () => {
    for (const good of ["Modesto", "Teamwork", "Raccoon", "Grape", "satoshi_21"]) expect(checkName(good), good).toEqual({ name: good });
  });
});

describe("a payout address", () => {
  it("is a complete Bitcoin or Solana address", () => {
    // The examples of BIP 173 and BIP 350, the first block's address and Solana's system program.
    expect(chainOf("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4")).toBe("Bitcoin");
    expect(chainOf("BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4")).toBe("Bitcoin");
    expect(chainOf("bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0")).toBe("Bitcoin");
    expect(chainOf("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).toBe("Bitcoin");
    expect(chainOf("3P14159f73E4gFr7JterCCQh9QjiTjiZrG")).toBe("Bitcoin");
    expect(chainOf("11111111111111111111111111111111")).toBe("Solana");
    expect(chainOf("A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS")).toBe("Solana");
  });

  it("is refused with a single wrong character", () => {
    for (const bad of ["bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t5", "bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb", "tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", "0x52908400098527886E0F7030069857D2E4169EE7", "", "bc1"]) expect(chainOf(bad), bad).toBeNull();
  });
});

describe("a run", () => {
  const secret = "s";
  const ode = song("ode");
  const start = 1_000_000;
  const end = start + lengthOf(chartOf(ode, "easy").song) * 1000 + 700;
  const ticket = () => readTicket(ticketFor("ode-easy", secret, start), secret)!;

  it("carries a ticket nobody else can write", () => {
    const t = ticketFor("ode-easy", secret, start);
    expect(readTicket(t, secret)).toMatchObject({ stage: "ode-easy", level: "easy", started: start });
    expect(readTicket(t.replace("ode", "elise"), secret)).toBeNull();
    expect(readTicket(t, "other")).toBeNull();
    for (const bad of [null, "", "a", "a.b", t + "x", "x".repeat(300)]) expect(readTicket(bad, secret)).toBeNull();
  });

  it("counts when it was played for as long as the song lasts", () => {
    expect(checkRun(ticket(), human(ode, "easy"), end)).toHaveProperty("hits");
    expect(checkRun(ticket(), human(ode, "easy"), start + 5000)).toHaveProperty("problem");
    expect(checkRun(ticket(), human(ode, "easy"), end + 3_600_000)).toHaveProperty("problem");
  });

  it("does not count with hits that cannot be", () => {
    const n = count(ode, "easy");
    const bad: unknown[] = [null, "x", [], [[0, 0], [0, 1]], [[n, 0]], [[-1, 0]], [[0, 500]], [[0, 0.5]], [[0]], [[0, "1"]], Array.from({ length: n + 1 }, (_, i) => [i, 0])];
    for (const hits of bad) expect(checkRun(ticket(), hits, end), JSON.stringify(hits)?.slice(0, 40)).toHaveProperty("problem");
  });

  it("does not count when it is more even than hands can be", () => {
    expect(checkRun(ticket(), Array.from({ length: 40 }, (_, i) => [i, 0]), end)).toHaveProperty("problem");
    expect(checkRun(ticket(), Array.from({ length: 40 }, (_, i) => [i, 20 + (i % 3)]), end)).toHaveProperty("problem");
    expect(checkRun(ticket(), human(ode, "easy", 9), end)).toHaveProperty("hits");
  });
});

describe("the ranking", () => {
  let db: Store;
  const start = 5_000_000;
  beforeEach(() => {
    db = memoryStore();
  });
  const go = (id: string, level: Level, who: { name?: string; key?: string }, spread = 30, hits = human(song(id), level, spread)) =>
    handIn(db, { run: ticketFor(`${song(id).id}-${level}`, db.secret, start), hits, ...who }, start + lengthOf(chartOf(song(id), level).song) * 1000 + 700);

  it("gives a new player a key once and counts later runs under it", async () => {
    const first = await go("ode", "easy", { name: "Mason" }, 90);
    expect(first.key).toMatch(/^[\w-]{32}$/);
    expect(first).toMatchObject({ name: "Mason", best: { place: 1, points: first.points }, total: { place: 1, points: first.points } });
    const second = await go("ode", "expert", { key: first.key }, 20);
    expect(second.key).toBeUndefined();
    expect(second.total.points).toBe(Math.max(second.points, first.points));
    expect(await readBoard(db, "all")).toEqual({ open: true, board: "all", players: 1, rows: [{ name: "Mason", points: second.total.points }] });
  });

  it("keeps the better run", async () => {
    const good = await go("jingle", "expert", { name: "Mason" }, 20);
    const worse = await go("jingle", "expert", { key: good.key }, 110);
    expect(worse.points).toBeLessThan(good.points);
    expect(worse.best.points).toBe(good.points);
  });

  it("orders players by points and shows nothing but names and points", async () => {
    await go("ode", "expert", { name: "Second" }, 90);
    const top = await go("ode", "expert", { name: "First" }, 20);
    await changePlayer(db, { key: top.key, payout: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4" });
    const board = await readBoard(db, "ode");
    expect(board.rows.map((r) => r.name)).toEqual(["First", "Second"]);
    expect(board.rows.every((r) => Object.keys(r).sort().join() === "name,points")).toBe(true);
    expect(JSON.stringify(board)).not.toMatch(/bc1/);
  });

  it("does not take the same run or ticket twice", async () => {
    const hits = human(song("ode"), "easy");
    const run = ticketFor("ode-easy", db.secret, start);
    const at = start + 60_000;
    const { key } = await handIn(db, { run, hits, name: "Mason" }, at);
    await expect(handIn(db, { run, hits: human(song("ode"), "easy"), key }, at)).rejects.toThrow(/already counted/);
    await expect(go("ode", "easy", { name: "Copycat" }, 0, hits)).rejects.toThrow(/already played/);
  });

  it("lets a run be handed in again after its name was taken", async () => {
    await go("ode", "easy", { name: "Mason" });
    const run = ticketFor("ode-easy", db.secret, start);
    const hits = human(song("ode"), "easy");
    await expect(handIn(db, { run, hits, name: "MASON" }, start + 60_000)).rejects.toThrow(PlayError);
    await expect(handIn(db, { run, hits, name: "Mason 2" }, start + 60_000)).resolves.toMatchObject({ name: "Mason 2" });
  });

  it("gives a name back when the run under it does not count", async () => {
    const hits = human(song("ode"), "easy");
    const run = ticketFor("ode-easy", db.secret, start);
    const at = start + 60_000;
    await handIn(db, { run, hits, name: "Mason" }, at);
    // The same ticket again, and the same hits on a new one: neither may keep a name for a player who has no entry.
    await expect(handIn(db, { run, hits: human(song("ode"), "easy"), name: "Quarry" }, at)).rejects.toThrow(/already counted/);
    await expect(go("ode", "easy", { name: "Cutter" }, 0, hits)).rejects.toThrow(/already played/);
    await expect(go("ode", "easy", { name: "Quarry" })).resolves.toMatchObject({ name: "Quarry" });
    await expect(go("ode", "easy", { name: "Cutter" })).resolves.toMatchObject({ name: "Cutter" });
    expect((await readBoard(db, "ode")).players).toBe(3);
  });

  it("shows a payout address only shortened and only to its player", async () => {
    const { key } = await go("ode", "easy", { name: "Mason" });
    expect(await changePlayer(db, { key })).toEqual({ name: "Mason", payout: null });
    const set = await changePlayer(db, { key, payout: " A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS " });
    expect(set.payout).toEqual({ chain: "Solana", short: "A7bdiY…QXaS" });
    expect((await changePlayer(db, { key })).payout).toEqual(set.payout);
    await expect(changePlayer(db, { key, payout: "bc1qwrong" })).rejects.toThrow(/complete Bitcoin or Solana/);
    expect((await changePlayer(db, { key, payout: "" })).payout).toBeNull();
    await expect(changePlayer(db, { key: "x".repeat(32) })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("changes a name and frees the old one", async () => {
    const { key } = await go("ode", "easy", { name: "Mason" });
    expect((await changePlayer(db, { key, name: "Quarry" })).name).toBe("Quarry");
    await expect(go("ode", "easy", { name: "Mason" })).resolves.toMatchObject({ name: "Mason" });
    await expect(changePlayer(db, { key, name: "mason" })).rejects.toThrow(/already plays/);
  });

  it("forgets a player who asks for it", async () => {
    const { key } = await go("ode", "easy", { name: "Mason" });
    await changePlayer(db, { key, payout: "11111111111111111111111111111111" });
    await deletePlayer(db, key);
    expect(await readBoard(db, "all")).toMatchObject({ players: 0, rows: [] });
    const left = await db.run(["HGET", "play:taken", "mason"]);
    expect(left).toEqual([null]);
    await expect(changePlayer(db, { key })).rejects.toThrow(/no entry/);
  });
});

describe("a contest", () => {
  const hour = 3_600_000;
  const start = 1_800_000_000_000;
  const contest = (prize: string) => JSON.stringify({ start, prize });
  let db: Store;
  beforeEach(() => {
    db = memoryStore();
  });
  const play = (level: Level, who: { name?: string; key?: string }, at: number) => {
    const s = song("ode");
    const began = Math.floor(at - lengthOf(chartOf(s, level).song) * 1000 - 700);
    return handIn(db, { run: ticketFor(`ode-${level}`, db.secret, began), hits: human(s, level), ...who }, at);
  };

  it("counts rounds of 48 hours from its start", () => {
    const c = contestFrom(contest("0.2 SOL"))!;
    expect(roundAt(c, start - 1)).toBeNull();
    expect(roundAt(c, start)).toEqual({ number: 1, ends: start + 48 * hour });
    expect(roundAt(c, start + 48 * hour)).toMatchObject({ number: 2 });
    for (const bad of [null, "", "x", "{}", contest("lots"), JSON.stringify({ start: "1", prize: "1 SOL" })]) expect(contestFrom(bad)).toBeNull();
    expect(["0.2 SOL", "1 BTC", "0.2", "-1 SOL", "0.2 USD", "<b> SOL"].map(isPrize)).toEqual([true, true, false, false, false, false]);
  });

  it("changes nothing while there is none", async () => {
    const { round } = await play("easy", { name: "Mason" }, start);
    expect(round).toBeUndefined();
    expect(await readBoard(db, "round", start)).toMatchObject({ board: "all", players: 1 });
    expect(await readBoard(db, "round", start)).not.toHaveProperty("round");
  });

  it("starts every round from zero, keeps its prize and names who won", async () => {
    await db.run(["SET", "play:contest", contest("0.2 SOL")]);
    const first = await play("hard", { name: "Mason" }, start + hour);
    await play("easy", { name: "Quarry" }, start + 2 * hour);
    expect(first.round).toEqual({ place: 1, points: first.points });
    await db.run(["SET", "play:contest", contest("0.5 SOL")]);
    expect(await readBoard(db, "round", start + 3 * hour)).toMatchObject({ board: "round", players: 2, round: { number: 1, prize: "0.2 SOL", winners: [] } });

    const later = start + 49 * hour;
    expect(await readBoard(db, "round", later)).toMatchObject({ players: 0, round: { number: 2, prize: "0.5 SOL", winners: [{ number: 1, name: "Mason", points: first.points, prize: "0.2 SOL", paid: false }] } });
    const weak = await play("easy", { key: first.key }, later);
    expect(weak.round).toEqual({ place: 1, points: weak.points });
    expect(weak.total.points).toBe(first.points);
    await db.run(["HSET", "play:paid", 1, "1"]);
    expect((await readBoard(db, "round", later)).round?.winners[0].paid).toBe(true);
  });

  it("keeps the better run of a round and forgets a player who asks for it", async () => {
    await db.run(["SET", "play:contest", contest("0.2 SOL")]);
    const good = await play("hard", { name: "Mason" }, start + hour);
    expect((await play("easy", { key: good.key }, start + 2 * hour)).round?.points).toBe(good.points);
    const later = start + 50 * hour;
    await deletePlayer(db, good.key, later);
    expect((await readBoard(db, "round", later)).round?.winners).toEqual([]);
    expect(await readBoard(db, "round", start + 3 * hour)).toMatchObject({ players: 0 });
    expect((await roundNow(db, later))?.number).toBe(2);
  });
});
