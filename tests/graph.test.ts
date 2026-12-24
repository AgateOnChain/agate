import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { buildGraph, DEFAULT_FILTERS, type BuildInput, type Expansion } from "@/lib/graph/model";
import { stonePlace } from "@/lib/agate/ground";
import { seedOf, stoneShape } from "@/lib/agate/shape";
import { COMPACT_LAYOUT, DESKTOP_LAYOUT, focusRows, layoutAfter, layoutGraph, NOTHING_LAID } from "@/lib/graph/layout";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";
import type { ActivityTx } from "@/lib/solana/fetch";
import { SOL_ASSET, type Movement, type ParsedTx } from "@/lib/solana/types";

const dir = fileURLToPath(new URL("./fixtures/", import.meta.url));

function fixture(name: string): ParsedTx {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  return parseTransaction(signature, raw as RawTransaction);
}

function activity(tx: ParsedTx): ActivityTx {
  const { tokenAccounts: _a, solChanges: _b, tokenChanges: _c, mintDecimals: _d, ...rest } = tx;
  void [_a, _b, _c, _d]; // Left out on purpose: an activity entry does not carry them.
  return { ...rest, net: {} };
}

const FEE_WALLET = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";
const BOT = "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4";
const TEAM = "AZ8A7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5";
const VAULT = "HEXHQrxzsPTGUvzUd9vZfrSSaJj9xizYw1eTrYA6iNgR";
const SNOWBALL = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";
const CAP = { root: 12, branch: 8 };

const base = (expansions: Expansion[], over: Partial<BuildInput> = {}): BuildInput => ({
  focus: expansions[0].address,
  expansions,
  kinds: {},
  filters: DEFAULT_FILTERS,
  cap: CAP,
  ...over,
});

describe("buildGraph with real transactions", () => {
  const txs = ["fee-claim-split", "sol-transfer", "usdc-payment", "first-claim"].map((n) => activity(fixture(n)));

  it("separates incoming from outgoing around the focus", () => {
    const g = buildGraph(base([{ address: FEE_WALLET, direction: "all", txs }]));
    expect(g.nodes.get(VAULT)?.side).toBe(-1);
    expect(g.nodes.get(BOT)?.side).toBe(1);
    expect(g.nodes.get(TEAM)?.side).toBe(1);
    expect(g.edges.has(`${VAULT}>${FEE_WALLET}`)).toBe(true);
    expect(g.edges.has(`${FEE_WALLET}>${BOT}`)).toBe(true);
    expect(g.edges.has(`${BOT}>${FEE_WALLET}`)).toBe(false);
  });

  it("adds amounts in base units per asset", () => {
    const g = buildGraph(base([{ address: FEE_WALLET, direction: "all", txs }]));
    const toBot = g.edges.get(`${FEE_WALLET}>${BOT}`)!;
    const expected = txs
      .flatMap((t) => t.movements)
      .filter((m) => m.from === FEE_WALLET && m.to === BOT && m.asset === SOL_ASSET)
      .reduce((n, m) => n + BigInt(m.amount), BigInt(0));
    expect(toBot.assets.get(SOL_ASSET)!.amount).toBe(expected);
    expect(expected > BigInt(0)).toBe(true);
  });

  it("does not count a shared transaction twice when both ends are expanded", () => {
    const one = buildGraph(base([{ address: FEE_WALLET, direction: "all", txs }]));
    const both = buildGraph(
      base([
        { address: FEE_WALLET, direction: "all", txs },
        { address: BOT, direction: "all", txs },
      ]),
    );
    const a = one.edges.get(`${FEE_WALLET}>${BOT}`)!;
    const b = both.edges.get(`${FEE_WALLET}>${BOT}`)!;
    expect(b.assets.get(SOL_ASSET)!.amount).toBe(a.assets.get(SOL_ASSET)!.amount);
    expect(b.movements.length).toBe(a.movements.length);
  });

  it("ignores failed transactions and reports them", () => {
    const failed = activity(fixture("failed-swap"));
    const g = buildGraph(base([{ address: failed.feePayer, direction: "all", txs: [failed] }]));
    expect(g.nodes.size).toBe(1);
    expect(g.stats.failed).toBe(1);
  });

  it("shows a burn as its own destination, not as a wallet", () => {
    const burn = activity(fixture("buyback-burn"));
    const g = buildGraph(base([{ address: BOT, direction: "all", txs: [burn] }]));
    const burned = [...g.nodes.values()].find((n) => n.kind === "burned")!;
    expect(burned.address).toBeNull();
    expect(burned.mint).toBe(SNOWBALL);
    expect(g.edges.get(`${BOT}>${burned.id}`)!.assets.get(SNOWBALL)!.amount).toBe(BigInt("6649960155"));
  });

  it("filters by asset, direction and wallet type", () => {
    const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    const onlyUsdc = buildGraph(base([{ address: FEE_WALLET, direction: "all", txs }], { filters: { ...DEFAULT_FILTERS, asset: usdc } }));
    for (const e of onlyUsdc.edges.values()) expect([...e.assets.keys()]).toEqual([usdc]);
    // the filter still offers every asset
    expect(onlyUsdc.assets.map((a) => a.asset)).toContain(SOL_ASSET);

    const incoming = buildGraph(base([{ address: FEE_WALLET, direction: "all", txs }], { filters: { ...DEFAULT_FILTERS, direction: "in" } }));
    for (const e of incoming.edges.values()) expect(e.to).toBe(FEE_WALLET);

    const wallets = buildGraph(
      base([{ address: FEE_WALLET, direction: "all", txs }], {
        kinds: { [VAULT]: "pda", [BOT]: "wallet", [TEAM]: "wallet" },
        filters: { ...DEFAULT_FILTERS, walletsOnly: true },
      }),
    );
    expect(wallets.nodes.has(VAULT)).toBe(false);
    expect(wallets.nodes.has(BOT)).toBe(true);
  });

  it("applies a minimum amount only to the selected asset", () => {
    const g = buildGraph(
      base([{ address: FEE_WALLET, direction: "all", txs }], {
        filters: { ...DEFAULT_FILTERS, asset: SOL_ASSET, minAmount: BigInt(500_000_000) },
      }),
    );
    for (const e of g.edges.values()) for (const m of e.movements) expect(BigInt(m.amount) >= BigInt(500_000_000)).toBe(true);
    expect(g.edges.size).toBeGreaterThan(0);
  });
});

// --- synthetic history for caps, stability and scale ---------------------------

function synthetic(focus: string, count: number, prefix = "W"): ActivityTx[] {
  const txs: ActivityTx[] = [];
  for (let i = 0; i < count; i++) {
    const other = `${prefix}${(i % 400).toString().padStart(5, "0")}`;
    const out = i % 3 !== 0;
    const m: Movement = {
      sig: `${prefix}sig${i}`,
      ix: "0",
      kind: "transfer",
      basis: "instruction",
      asset: SOL_ASSET,
      decimals: 9,
      amount: String(1000 + i),
      from: out ? focus : other,
      to: out ? other : focus,
      program: "11111111111111111111111111111111",
    };
    txs.push({
      sig: `${prefix}sig${i}`,
      slot: 1000 - i,
      blockTime: 1_700_000_000 - i * 60,
      status: "success",
      fee: "5000",
      feePayer: out ? focus : other,
      signers: [out ? focus : other],
      programs: ["11111111111111111111111111111111"],
      category: "transfer",
      movements: [m],
      net: {},
    });
  }
  return txs;
}

describe("display cap", () => {
  it("folds the lightest counterparties into one group and keeps the totals", () => {
    const txs = synthetic("FOCUS", 600);
    const g = buildGraph(base([{ address: "FOCUS", direction: "all", txs }]));
    const right = [...g.nodes.values()].filter((n) => n.depth === 1 && n.side === 1);
    expect(right.length).toBe(CAP.root);
    const more = right.find((n) => n.kind === "more")!;
    expect(more.hidden!.length).toBeGreaterThan(0);
    const total = [...g.edges.values()].filter((e) => e.from === "FOCUS").reduce((n, e) => n + e.assets.get(SOL_ASSET)!.amount, BigInt(0));
    const expected = txs.flatMap((t) => t.movements).filter((m) => m.from === "FOCUS").reduce((n, m) => n + BigInt(m.amount), BigInt(0));
    expect(total).toBe(expected);
  });
});

describe("layout", () => {
  it("keeps existing positions when another node is opened", () => {
    const txs = synthetic("FOCUS", 60);
    const first = buildGraph(base([{ address: "FOCUS", direction: "all", txs }]));
    const p1 = layoutGraph(first, new Map(), DESKTOP_LAYOUT);
    const child = [...first.nodes.values()].find((n) => n.depth === 1 && n.kind !== "more")!;
    const second = buildGraph(
      base([
        { address: "FOCUS", direction: "all", txs },
        { address: child.id, direction: "all", txs: synthetic(child.id, 30, "X") },
      ]),
    );
    const p2 = layoutGraph(second, p1, DESKTOP_LAYOUT);
    for (const [id, p] of p1) if (second.nodes.has(id)) expect(p2.get(id)).toEqual(p);
    expect(p2.size).toBeGreaterThan(p1.size);
  });

  describe("with the layout before it", () => {
    const txs = synthetic("FOCUS", 60);
    const alone = buildGraph(base([{ address: "FOCUS", direction: "all", txs }]));
    const child = [...alone.nodes.values()].find((n) => n.depth === 1 && n.kind !== "more")!;
    const opened = buildGraph(
      base([
        { address: "FOCUS", direction: "all", txs },
        { address: child.id, direction: "all", txs: synthetic(child.id, 30, "X") },
      ]),
    );
    const first = layoutAfter(NOTHING_LAID, alone, DESKTOP_LAYOUT, true);

    it("is the same object while nothing changed", () => {
      expect(layoutAfter(first, alone, DESKTOP_LAYOUT, true)).toBe(first);
      expect(layoutAfter(first, alone, DESKTOP_LAYOUT, false)).toBe(first);
    });

    it("keeps every node in place when a counterparty is opened", () => {
      const second = layoutAfter(first, opened, DESKTOP_LAYOUT, false);
      expect(second).not.toBe(first);
      for (const [id, p] of first.positions) if (opened.nodes.has(id)) expect(second.positions.get(id)).toEqual(p);
      expect(second.positions.size).toBeGreaterThan(first.positions.size);
    });

    it("starts from nothing when asked to rebalance, in another layout or for another address", () => {
      const moved = new Map([...first.positions].map(([id, p]) => [id, { x: p.x + 5000, y: p.y + 5000 }]));
      const shifted = { ...first, positions: moved };
      const fresh = layoutGraph(opened, new Map(), DESKTOP_LAYOUT);
      // Had the old positions been used, the nodes would sit 5000 units away.
      expect(layoutAfter(shifted, opened, DESKTOP_LAYOUT, true).positions).toEqual(fresh);
      expect(layoutAfter(shifted, opened, COMPACT_LAYOUT, false).positions).toEqual(layoutGraph(opened, new Map(), COMPACT_LAYOUT));
      const other = buildGraph(base([{ address: child.id, direction: "all", txs: synthetic(child.id, 30, "X") }]));
      expect(layoutAfter(shifted, other, DESKTOP_LAYOUT, false).positions).toEqual(layoutGraph(other, new Map(), DESKTOP_LAYOUT));
    });
  });

  it("puts sources left and destinations right of the focus", () => {
    const g = buildGraph(base([{ address: "FOCUS", direction: "all", txs: synthetic("FOCUS", 40) }]));
    const pos = layoutGraph(g, new Map(), DESKTOP_LAYOUT);
    for (const n of g.nodes.values()) {
      if (n.depth !== 1) continue;
      expect(Math.sign(pos.get(n.id)!.x)).toBe(n.side);
    }
  });

  it("stands the counterparties of the focus on one band of its stone", () => {
    for (const o of [DESKTOP_LAYOUT, COMPACT_LAYOUT]) {
      for (const n of [3, 12, 60, 400]) {
        const g = buildGraph(base([{ address: "FOCUS", direction: "all", txs: synthetic("FOCUS", n) }]));
        const pos = layoutGraph(g, new Map(), o);
        const shape = stoneShape(seedOf("FOCUS"));
        const at = [...g.nodes.values()].filter((x) => x.depth === 1).map((x) => stonePlace(shape, pos.get(x.id)!.x, pos.get(x.id)!.y));
        expect(at.length).toBeGreaterThan(1);
        for (const r of at) expect(r).toBeCloseTo(at[0], 3);
        expect(at[0]).toBeGreaterThanOrEqual(o.reach - 0.001);
        expect(focusRows(g, pos)).toEqual([expect.closeTo(at[0], 3), expect.closeTo(at[0], 3)]);
      }
    }
  });

  it("finds a free place at the edge for a counterparty that arrives later", () => {
    const early = buildGraph(base([{ address: "FOCUS", direction: "all", txs: synthetic("FOCUS", 24) }]));
    const p1 = layoutGraph(early, new Map(), DESKTOP_LAYOUT);
    const late = buildGraph(base([{ address: "FOCUS", direction: "all", txs: [...synthetic("FOCUS", 24), ...synthetic("FOCUS", 30, "LATE")] }]));
    const p2 = layoutGraph(late, p1, DESKTOP_LAYOUT);
    for (const [id, p] of p1) if (late.nodes.has(id)) expect(p2.get(id)).toEqual(p);
    const ring = [...late.nodes.values()].filter((x) => x.depth === 1);
    expect(ring.length).toBeGreaterThan([...early.nodes.values()].filter((x) => x.depth === 1).length);
    for (const a of ring) {
      expect(Math.sign(p2.get(a.id)!.x)).toBe(a.side);
      for (const b of ring) {
        if (a.id === b.id || a.side !== b.side) continue;
        const [p, q] = [p2.get(a.id)!, p2.get(b.id)!];
        expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(20);
      }
    }
  });

  it("places what lies beyond an opened address outside the stone", () => {
    const txs = synthetic("FOCUS", 60);
    const alone = buildGraph(base([{ address: "FOCUS", direction: "all", txs }]));
    const child = [...alone.nodes.values()].find((n) => n.depth === 1 && n.kind !== "more")!;
    const g = buildGraph(
      base([
        { address: "FOCUS", direction: "all", txs },
        { address: child.id, direction: "all", txs: synthetic(child.id, 30, "X") },
      ]),
    );
    const pos = layoutGraph(g, layoutGraph(alone, new Map(), DESKTOP_LAYOUT), DESKTOP_LAYOUT);
    const [, edge] = focusRows(g, pos)!;
    const shape = stoneShape(seedOf("FOCUS"));
    const beyond = [...g.nodes.values()].filter((n) => n.depth === 2 && n.side === child.side);
    expect(beyond.length).toBeGreaterThan(0);
    for (const n of beyond) expect(stonePlace(shape, pos.get(n.id)!.x, pos.get(n.id)!.y)).toBeGreaterThan(edge + 60);
  });

  it("leaves room for every label", () => {
    const g = buildGraph(base([{ address: "FOCUS", direction: "all", txs: synthetic("FOCUS", 200) }]));
    const pos = layoutGraph(g, new Map(), DESKTOP_LAYOUT);
    const right = [...g.nodes.values()].filter((n) => n.depth === 1 && n.side === 1).map((n) => pos.get(n.id)!.y).sort((a, b) => a - b);
    for (let i = 1; i < right.length; i++) expect(right[i] - right[i - 1]).toBeGreaterThanOrEqual(DESKTOP_LAYOUT.gap - 0.001);
  });
});

describe("scale", () => {
  it("builds and lays out 20,000 transactions quickly", () => {
    const txs = synthetic("FOCUS", 20_000);
    const t0 = performance.now();
    const g = buildGraph(base([{ address: "FOCUS", direction: "all", txs }]));
    layoutGraph(g, new Map(), DESKTOP_LAYOUT);
    const ms = performance.now() - t0;
    expect(g.stats.transactions).toBe(20_000);
    expect(g.nodes.size).toBeLessThanOrEqual(1 + CAP.root * 2);
    expect(ms).toBeLessThan(400);
  });
});
