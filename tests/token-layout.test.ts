import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bandRadius, seedOf, stoneShape } from "@/lib/agate/shape";
import type { ActivityTx } from "@/lib/solana/fetch";
import { layoutToken, markRadius, TOKEN_COMPACT, TOKEN_DESKTOP, type Placed } from "@/lib/token/layout";
import { buildTokenNetwork, type ListedOwner } from "@/lib/token/network";

const MINT = "mint";
const SHAPE = stoneShape(seedOf(MINT));

const transfer = (i: number, from: string, to: string, amount = 100): ActivityTx => ({
  sig: `sig${i}`,
  slot: 1000 + i,
  blockTime: 1_700_000_000 + i,
  status: "success",
  fee: "5000",
  feePayer: to,
  signers: [to],
  programs: [],
  category: "swap",
  movements: [{ sig: `sig${i}`, ix: "0", kind: "transfer", basis: "instruction", asset: MINT, decimals: 6, amount: String(amount), from, to, program: "p" }],
  net: {},
});

const network = (txs: ActivityTx[], hubs: string[], holders: ListedOwner[] | null = null) =>
  buildTokenNetwork({ mint: MINT, txs, kinds: Object.fromEntries(hubs.map((h) => [h, "program-account" as const])), holders, balances: {}, cap: 500 });

const dist = (a: Placed, b: Placed) => Math.hypot(a.x - b.x, a.y - b.y);
/** Smallest turn between two angles. */
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe("layoutToken", () => {
  it("puts the token in the middle", () => {
    const pos = layoutToken(network([], []), SHAPE, TOKEN_DESKTOP);
    expect(pos.get(MINT)).toMatchObject({ x: 0, y: 0, ring: "core" });
  });

  it("orders the rings: programs nearest the core, then the largest owners, then everyone else", () => {
    const holders: ListedOwner[] = [{ owner: "whale", accounts: ["a"], amount: BigInt(10), programHeld: false }];
    const pos = layoutToken(network([transfer(1, "pool", "buyer")], ["pool"], holders), SHAPE, TOKEN_DESKTOP);
    const r = (id: string) => Math.hypot(pos.get(id)!.x, pos.get(id)!.y);
    expect(pos.get("pool")!.ring).toBe("hub");
    expect(pos.get("whale")!.ring).toBe("holder");
    expect(pos.get("buyer")!.ring).toBe("active");
    expect(r("pool")).toBeLessThan(r("whale"));
    expect(r("whale")).toBeLessThan(r("buyer"));
  });

  it("follows the outline of the stone, so the rings are its bands", () => {
    const pos = layoutToken(network([transfer(1, "pool", "buyer")], ["pool"]), SHAPE, TOKEN_DESKTOP);
    for (const id of ["pool", "buyer"]) {
      const p = pos.get(id)!;
      expect(Math.hypot(p.x, p.y)).toBeCloseTo(p.radius * bandRadius(SHAPE, 1, p.angle), 6);
      expect(Math.atan2(p.y, p.x)).toBeCloseTo(Math.atan2(Math.sin(p.angle), Math.cos(p.angle)), 6);
    }
  });

  it("keeps the addresses of a hub together, on its side of the stone", () => {
    const txs = [
      ...Array.from({ length: 6 }, (_, i) => transfer(i, "poolA", `a${i}`)),
      ...Array.from({ length: 6 }, (_, i) => transfer(10 + i, "poolB", `b${i}`)),
    ];
    const pos = layoutToken(network(txs, ["poolA", "poolB"]), SHAPE, TOKEN_DESKTOP);
    for (let i = 0; i < 6; i++) {
      expect(turn(pos.get(`a${i}`)!.angle, pos.get("poolA")!.angle)).toBeLessThan(turn(pos.get(`a${i}`)!.angle, pos.get("poolB")!.angle));
      expect(turn(pos.get(`b${i}`)!.angle, pos.get("poolB")!.angle)).toBeLessThan(turn(pos.get(`b${i}`)!.angle, pos.get("poolA")!.angle));
    }
  });

  it("gives a busier hub the wider part of the ring", () => {
    const txs = [...Array.from({ length: 12 }, (_, i) => transfer(i, "big", `a${i}`)), transfer(50, "small", "b0"), transfer(51, "small", "b1")];
    const pos = layoutToken(network(txs, ["big", "small"]), SHAPE, TOKEN_DESKTOP);
    const spread = (ids: string[]) => {
      const angles = ids.map((id) => pos.get(id)!.angle).sort((x, y) => x - y);
      return angles[angles.length - 1] - angles[0];
    };
    expect(spread(Array.from({ length: 12 }, (_, i) => `a${i}`))).toBeGreaterThan(spread(["b0", "b1"]) * 2);
  });

  it("leaves the stone to the addresses: a program account nobody traded with takes only the room it needs", () => {
    const txs = [
      ...Array.from({ length: 16 }, (_, i) => transfer(i, "big", `a${i}`)),
      transfer(40, "big", "route1"),
      transfer(41, "route1", "route2"),
      transfer(42, "route2", "route3"),
      transfer(43, "route3", "route4"),
    ];
    const pos = layoutToken(network(txs, ["big", "route1", "route2", "route3", "route4"]), SHAPE, TOKEN_DESKTOP);
    const angles = Array.from({ length: 16 }, (_, i) => pos.get(`a${i}`)!.angle).sort((x, y) => x - y);
    expect(angles[15] - angles[0]).toBeGreaterThan(Math.PI * 1.5);
    // The program accounts still do not touch.
    const routes = ["route1", "route2", "route3", "route4"].map((id) => pos.get(id)!);
    for (let i = 0; i < routes.length; i++) for (let j = i + 1; j < routes.length; j++) expect(dist(routes[i], routes[j])).toBeGreaterThanOrEqual(TOKEN_DESKTOP.spacing * 0.6);
  });

  it("places owners that moved nothing in the loaded period too", () => {
    const holders: ListedOwner[] = Array.from({ length: 8 }, (_, i) => ({ owner: `h${i}`, accounts: [`acc${i}`], amount: BigInt(100 - i), programHeld: false }));
    const pos = layoutToken(network([], [], holders), SHAPE, TOKEN_DESKTOP);
    expect(pos.size).toBe(9);
    // With nothing else on the ring they spread around the whole stone.
    const angles = holders.map((h) => pos.get(h.owner!)!.angle).sort((x, y) => x - y);
    expect(angles[angles.length - 1] - angles[0]).toBeGreaterThan(Math.PI);
  });

  it("gives a large holder the room its mark needs: no two marks touch, whatever the shares", async () => {
    // A few very large holders among many small ones, as most tokens have them.
    const shares = fc.tuple(fc.array(fc.integer({ min: 700, max: 2400 }), { minLength: 1, maxLength: 4 }), fc.array(fc.integer({ min: 1, max: 10 }), { maxLength: 36, size: "max" })).map(([large, small]) => [...large, ...small]);
    await fc.assert(
      fc.property(shares, fc.constantFrom(TOKEN_DESKTOP, TOKEN_COMPACT), (list, o) => {
        const supply = BigInt(10_000);
        const holders: ListedOwner[] = [...list].sort((a, b) => b - a).map((v, i) => ({ owner: `h${i}`, accounts: [`a${i}`], amount: BigInt(v), programHeld: false }));
        const net = network([], [], holders);
        const pos = layoutToken(net, SHAPE, o, supply);
        const all = holders.map((h) => ({ p: pos.get(h.owner!)!, r: markRadius(net.nodes.get(h.owner!)!, supply, o) }));
        for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) expect(dist(all[i].p, all[j].p)).toBeGreaterThan(all[i].r + all[j].r);
      }),
      { numRuns: 200 },
    );
  });

  it("draws a mark larger the more its address holds, and never so small that it cannot be seen", () => {
    const net = network([], [], [30, 5, 1].map((v, i) => ({ owner: `h${i}`, accounts: [`a${i}`], amount: BigInt(v), programHeld: false })));
    const r = [0, 1, 2].map((i) => markRadius(net.nodes.get(`h${i}`)!, BigInt(1000), TOKEN_DESKTOP));
    expect(r[0]).toBeGreaterThan(r[1]);
    expect(r[1]).toBeGreaterThan(r[2]);
    expect(r[2]).toBeGreaterThanOrEqual(4);
    // Not read yet, or no supply to measure against: the smallest mark, not a guess.
    expect(markRadius(net.nodes.get("h0")!, null, TOKEN_DESKTOP)).toBeLessThanOrEqual(r[2]);
  });

  it("is the same picture every time for the same data", () => {
    const txs = Array.from({ length: 9 }, (_, i) => transfer(i, i % 2 ? "poolA" : "poolB", `w${i}`));
    const a = layoutToken(network(txs, ["poolA", "poolB"]), SHAPE, TOKEN_DESKTOP);
    const b = layoutToken(network([...txs].reverse(), ["poolB", "poolA"]), SHAPE, TOKEN_DESKTOP);
    expect(a.size).toBe(12);
    expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
  });

  it("closes a full turn without two neighbours in the same row", () => {
    // One pool with everyone around it fills the whole circle, so the last address stands next to the first.
    // With an odd number in two rows both used to land in the inner row, half as far apart as any other pair.
    for (const o of [TOKEN_COMPACT, TOKEN_DESKTOP]) {
      for (let wallets = 2; wallets <= 260; wallets++) {
        const txs = Array.from({ length: wallets }, (_, i) => transfer(i, "pool", `w${i}`));
        const pos = layoutToken(network(txs, ["pool"]), SHAPE, o);
        const first = pos.get("w0")!;
        let nearest = Infinity;
        for (const [id, p] of pos) if (id !== "w0" && p.ring === "active") nearest = Math.min(nearest, dist(first, p));
        expect(nearest, `${wallets} wallets`).toBeGreaterThanOrEqual(o.spacing * 0.6);
      }
    }
  });

  it("never puts two addresses on top of each other, however many there are", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 0, max: 140 }), fc.integer({ min: 0, max: 20 }), fc.boolean(), (hubs, wallets, listed, compact) => {
        const names = Array.from({ length: hubs }, (_, i) => `pool${i}`);
        const txs = Array.from({ length: wallets }, (_, i) => transfer(i, names[i % hubs], `w${i}`, 1 + (i % 7)));
        const holders: ListedOwner[] = Array.from({ length: listed }, (_, i) => ({ owner: `h${i}`, accounts: [`acc${i}`], amount: BigInt(1000 - i), programHeld: false }));
        const o = compact ? TOKEN_COMPACT : TOKEN_DESKTOP;
        const pos = layoutToken(network(txs, names, holders), SHAPE, o);
        // A pool only exists in the network once something moved through it.
        expect(pos.size).toBe(1 + Math.min(hubs, wallets) + wallets + listed);
        const all = [...pos.values()];
        for (let i = 0; i < all.length; i++) {
          for (let j = i + 1; j < all.length; j++) expect(dist(all[i], all[j])).toBeGreaterThanOrEqual(o.spacing * 0.6);
        }
      }),
      { numRuns: 40 },
    );
  });
});
