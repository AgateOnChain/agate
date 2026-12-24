import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { ActivityTx } from "@/lib/solana/fetch";
import { parseTransaction, type RawTransaction } from "@/lib/solana/parse";
import type { Movement, ParsedTx } from "@/lib/solana/types";
import { buildTokenNetwork, edgeTrade, tradeOf, transferSteps, type TokenNetworkInput } from "@/lib/token/network";

const dir = fileURLToPath(new URL("./fixtures/", import.meta.url));

function fixture(name: string): ActivityTx {
  const { signature, ...raw } = JSON.parse(readFileSync(dir + name + ".json", "utf8"));
  const tx: ParsedTx = parseTransaction(signature, raw as RawTransaction);
  const { tokenAccounts: _a, solChanges: _b, tokenChanges: _c, mintDecimals: _d, ...rest } = tx;
  void [_a, _b, _c, _d]; // Left out on purpose: an activity entry does not carry them.
  return { ...rest, net: {} };
}

const SNOWBALL = "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump";
/** The pool most of the recorded trades went through, and a second one an arbitrage touched. */
const POOL = "4KfHWqcSJWsrTq19FLzFYm3cGN4oASAj7ZCiUoFx16KS";
const BUYER = "AxR7o";
const TRADER = "BUjmM63HQazD25wYpkpM7GYkYNpu34LUexrQLZnDbk5v";

const buy = fixture("token/buy-through-aggregator");
const sell = fixture("token/sell-to-pool");
const buyAgain = fixture("token/buy-from-pool");
const passThrough = fixture("token/pass-through");
const sellPlus = fixture("token/sell-with-second-transfer");
const setup = fixture("token/account-setup");
const burn = fixture("buyback-burn");
const failed = fixture("failed-swap");

/** The addresses the recorded transactions moved the token between, by their first characters. */
const party = (tx: ActivityTx, start: string): string => {
  for (const m of tx.movements) {
    if (m.from?.startsWith(start)) return m.from;
    if (m.to?.startsWith(start)) return m.to;
  }
  throw new Error(`no party starting with ${start}`);
};

const input = (txs: ActivityTx[], over: Partial<TokenNetworkInput> = {}): TokenNetworkInput => ({
  mint: SNOWBALL,
  txs,
  kinds: { [POOL]: "program-account" },
  holders: null,
  balances: {},
  cap: 60,
  ...over,
});

const ofMint = (tx: ActivityTx): Movement[] => tx.movements.filter((m) => m.asset === SNOWBALL);
const sum = (list: Movement[]) => list.reduce((n, m) => n + BigInt(m.amount), BigInt(0));

describe("buildTokenNetwork with recorded transactions", () => {
  it("puts the token at the core, whatever was loaded", () => {
    const net = buildTokenNetwork(input([]));
    expect(net.nodes.get(SNOWBALL)).toMatchObject({ tier: "core", kind: "mint", address: SNOWBALL });
    expect(net.nodes.size).toBe(1);
    expect(net.edges.size).toBe(0);
  });

  it("draws a purchase as tokens moving from the pool to the buyer", () => {
    const net = buildTokenNetwork(input([buy]));
    const buyer = party(buy, BUYER);
    const edge = net.edges.get(`${POOL}>${buyer}`);
    expect(edge).toBeDefined();
    expect(edge!.assets.get(SNOWBALL)!.amount).toBe(sum(ofMint(buy)));
    expect(net.nodes.get(POOL)).toMatchObject({ tier: "hub", sent: sum(ofMint(buy)), received: BigInt(0) });
    expect(net.nodes.get(buyer)).toMatchObject({ tier: "active", received: sum(ofMint(buy)), sent: BigInt(0), txCount: 1 });
  });

  it("leaves out everything that is not this token", () => {
    const net = buildTokenNetwork(input([buy]));
    for (const edge of net.edges.values()) {
      expect([...edge.assets.keys()]).toEqual([SNOWBALL]);
      for (const m of edge.movements) expect(m.asset).toBe(SNOWBALL);
    }
    // The buyer paid in SOL. Neither that payment nor its recipients belong in the token's network.
    const others = buy.movements.filter((m) => m.asset !== SNOWBALL);
    expect(others.length).toBeGreaterThan(0);
    expect(net.stats.movements).toBe(ofMint(buy).length);
  });

  it("keeps both directions for a wallet that sold and bought", () => {
    const net = buildTokenNetwork(input([buyAgain, sell]));
    const node = net.nodes.get(TRADER)!;
    expect(node.sent).toBe(sum(ofMint(sell)));
    expect(node.received).toBe(sum(ofMint(buyAgain)));
    expect(node.txCount).toBe(2);
    expect(net.edges.has(`${TRADER}>${POOL}`)).toBe(true);
    expect(net.edges.has(`${POOL}>${TRADER}`)).toBe(true);
    expect(node.last).toBe(buyAgain.blockTime);
  });

  it("marks an address that kept nothing in any of its transactions", () => {
    const net = buildTokenNetwork(input([passThrough, buy]));
    const through = party(passThrough, "signu");
    expect(net.nodes.get(through)!.passThrough).toBe(true);
    expect(net.nodes.get(through)!.received).toBe(net.nodes.get(through)!.sent);
    expect(net.nodes.get(party(buy, BUYER))!.passThrough).toBe(false);
  });

  it("counts a transaction that only names the token without drawing anything for it", () => {
    const net = buildTokenNetwork(input([setup, buy]));
    expect(net.stats.transactions).toBe(2);
    expect(net.stats.withMovement).toBe(1);
    expect(net.nodes.has(setup.feePayer)).toBe(false);
  });

  it("ignores a failed transaction and reports it", () => {
    const net = buildTokenNetwork(input([failed]));
    expect(net.nodes.size).toBe(1);
    expect(net.stats.failed).toBe(1);
    expect(net.stats.withMovement).toBe(0);
  });

  it("draws a burn as tokens returning to the core", () => {
    const net = buildTokenNetwork(input([burn]));
    const burns = ofMint(burn).filter((m) => m.kind === "burn");
    expect(burns.length).toBeGreaterThan(0);
    const edge = net.edges.get(`${burns[0].from}>${SNOWBALL}`)!;
    expect(edge.assets.get(SNOWBALL)!.amount).toBe(sum(burns));
    expect(net.burned).toBe(sum(burns));
    expect(net.nodes.get(SNOWBALL)!.received).toBe(sum(burns));
  });

  it("names the hub each address exchanged the most tokens with", () => {
    const net = buildTokenNetwork(input([sellPlus, buy]));
    const seller = party(sellPlus, "5mVij");
    expect(net.nodes.get(seller)!.hub).toBe(POOL);
    expect(net.nodes.get(POOL)!.hub).toBeNull();
  });

  it("covers the span of the loaded transactions", () => {
    const net = buildTokenNetwork(input([buy, sell, setup]));
    const times = [buy, sell, setup].map((t) => t.blockTime!);
    expect(net.span).toEqual({ first: Math.min(...times), last: Math.max(...times) });
  });
});

describe("buildTokenNetwork with the largest accounts", () => {
  const WHALE = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
  const holders = [
    { owner: POOL, accounts: ["poolVault"], amount: BigInt(500), programHeld: true },
    { owner: WHALE, accounts: ["a1", "a2"], amount: BigInt(300), programHeld: false },
    { owner: null, accounts: ["orphan"], amount: BigInt(100), programHeld: false },
  ];

  it("places listed owners without any loaded transfer", () => {
    const net = buildTokenNetwork(input([], { holders }));
    expect(net.nodes.get(POOL)).toMatchObject({ tier: "hub", rank: 1, balance: BigInt(500), txCount: 0 });
    expect(net.nodes.get(WHALE)).toMatchObject({ tier: "holder", rank: 2, balance: BigInt(300), kind: "unknown" });
    // An account whose owner the node did not report still holds tokens. It stands under its own address.
    expect(net.nodes.get("orphan")).toMatchObject({ tier: "holder", rank: 3, balance: BigInt(100), address: "orphan" });
  });

  it("keeps a listed owner a holder when it also traded", () => {
    const buyer = party(buy, BUYER);
    const net = buildTokenNetwork(input([buy], { holders: [{ owner: buyer, accounts: ["x"], amount: BigInt(42), programHeld: false }] }));
    expect(net.nodes.get(buyer)).toMatchObject({ tier: "holder", rank: 1, balance: BigInt(42), received: sum(ofMint(buy)) });
  });

  it("attaches a balance that was read for an address outside the list", () => {
    const buyer = party(buy, BUYER);
    const net = buildTokenNetwork(input([buy], { balances: { [buyer]: BigInt(7) } }));
    expect(net.nodes.get(buyer)!.balance).toBe(BigInt(7));
    expect(net.nodes.get(POOL)!.balance).toBeNull();
  });
});

describe("buildTokenNetwork keeps the picture readable", () => {
  const wallet = (i: number) => `wallet${String(i).padStart(3, "0")}`;
  const transfer = (i: number, amount: number, time: number): ActivityTx => ({
    sig: `sig${i}`,
    slot: 1000 + i,
    blockTime: time,
    status: "success",
    fee: "5000",
    feePayer: wallet(i),
    signers: [wallet(i)],
    programs: [],
    category: "swap",
    movements: [{ sig: `sig${i}`, ix: "0", kind: "transfer", basis: "instruction", asset: SNOWBALL, decimals: 6, amount: String(amount), from: POOL, to: wallet(i), program: "p" }],
    net: {},
  });

  it("draws the addresses that moved the most and counts the rest", () => {
    const txs = Array.from({ length: 10 }, (_, i) => transfer(i, (i + 1) * 100, 1_700_000_000 + i));
    const net = buildTokenNetwork(input(txs, { cap: 4 }));
    const drawn = [...net.nodes.values()].filter((n) => n.tier === "active").map((n) => n.id);
    expect(drawn.sort()).toEqual([wallet(6), wallet(7), wallet(8), wallet(9)]);
    expect(net.hidden).toBe(6);
    // The pool still shows everything it sent, also to addresses that are not drawn.
    expect(net.nodes.get(POOL)!.sent).toBe(BigInt(5500));
    for (const e of net.edges.values()) expect(net.nodes.has(e.from) && net.nodes.has(e.to)).toBe(true);
  });

  it("never folds a listed owner or a hub away", () => {
    const txs = Array.from({ length: 6 }, (_, i) => transfer(i, 100 - i, 1_700_000_000 + i));
    const net = buildTokenNetwork(input(txs, { cap: 2, holders: [{ owner: wallet(5), accounts: ["a"], amount: BigInt(1), programHeld: false }] }));
    expect(net.nodes.has(wallet(5))).toBe(true);
    expect(net.nodes.has(POOL)).toBe(true);
    expect([...net.nodes.values()].filter((n) => n.tier === "active").length).toBe(2);
  });

  it("adds up exactly what the loaded transfers moved", async () => {
    const movement = fc.record({
      from: fc.integer({ min: 0, max: 5 }),
      to: fc.integer({ min: 0, max: 5 }),
      amount: fc.bigInt({ min: BigInt(1), max: BigInt("18446744073709551615") }),
      other: fc.boolean(),
    });
    await fc.assert(
      fc.property(fc.array(fc.array(movement, { minLength: 1, maxLength: 4 }), { maxLength: 12 }), (groups) => {
        const txs: ActivityTx[] = groups.map((g, i) => ({
          ...transfer(i, 1, 1_700_000_000 + i),
          movements: g.map((m, j) => ({
            sig: `sig${i}`,
            ix: String(j),
            kind: "transfer" as const,
            basis: "instruction" as const,
            asset: m.other ? "SOL" : SNOWBALL,
            decimals: m.other ? 9 : 6,
            amount: m.amount.toString(),
            from: wallet(m.from),
            to: wallet(m.to),
            program: "p",
          })),
        }));
        const net = buildTokenNetwork(input(txs, { cap: 100, kinds: {} }));
        const expected = txs
          .flatMap((t) => t.movements)
          .filter((m) => m.asset === SNOWBALL && m.from !== m.to)
          .reduce((n, m) => n + BigInt(m.amount), BigInt(0));
        let drawn = BigInt(0);
        for (const e of net.edges.values()) drawn += e.assets.get(SNOWBALL)!.amount;
        let received = BigInt(0);
        let sent = BigInt(0);
        for (const n of net.nodes.values()) {
          received += n.received;
          sent += n.sent;
        }
        expect(drawn).toBe(expected);
        expect(received).toBe(expected);
        expect(sent).toBe(expected);
      }),
    );
  });
});

describe("transferSteps", () => {
  it("lists every drawn transfer once, oldest first", () => {
    const net = buildTokenNetwork(input([buyAgain, sell, buy]));
    const steps = transferSteps(net);
    expect(steps.length).toBe(net.stats.movements);
    expect(steps.map((s) => s.slot)).toEqual([...steps.map((s) => s.slot)].sort((a, b) => a - b));
    expect(steps[0].sig).toBe(sell.sig);
    expect(steps[steps.length - 1].sig).toBe(buyAgain.sig);
    for (const step of steps) {
      const edge = net.edges.get(step.edge)!;
      expect([edge.from, edge.to]).toEqual([step.from, step.to]);
    }
  });

  it("keeps the transfers of one transaction in the order of its instructions", () => {
    const steps = transferSteps(buildTokenNetwork(input([sellPlus])));
    expect(steps.length).toBe(ofMint(sellPlus).length);
    expect(steps.map((s) => s.ix)).toEqual(ofMint(sellPlus).map((m) => m.ix));
  });

  it("adds up to what the lines carry", () => {
    const net = buildTokenNetwork(input([buy, sell, buyAgain, passThrough, sellPlus, burn]));
    const perEdge = new Map<string, bigint>();
    for (const s of transferSteps(net)) perEdge.set(s.edge, (perEdge.get(s.edge) ?? BigInt(0)) + s.amount);
    for (const e of net.edges.values()) expect(perEdge.get(e.id)).toBe(e.assets.get(SNOWBALL)!.amount);
  });

  it("leaves out transfers to addresses that are not drawn", () => {
    const net = buildTokenNetwork(input([buy, sell, buyAgain, passThrough, sellPlus], { cap: 1 }));
    for (const s of transferSteps(net)) expect(net.nodes.has(s.from) && net.nodes.has(s.to)).toBe(true);
  });
});

describe("swaps an address signed itself", () => {
  it("counts a purchase for the address whose own swap left it with more of the token", () => {
    const net = buildTokenNetwork(input([buy]));
    const buyer = net.nodes.get(party(buy, BUYER))!;
    expect(buy.signers).toContain(buyer.id);
    expect(buyer.bought).toBe(sum(ofMint(buy)));
    expect(buyer.sold).toBe(BigInt(0));
    expect(buyer.lastSwap).toBe(buy.blockTime);
  });

  it("counts a sale, and both for an address that did both", () => {
    const net = buildTokenNetwork(input([buyAgain, sell]));
    const trader = net.nodes.get(TRADER)!;
    expect(trader.sold).toBe(sum(ofMint(sell)));
    expect(trader.bought).toBe(sum(ofMint(buyAgain)));
    expect(trader.lastSwap).toBe(buyAgain.blockTime);
  });

  it("does not call an address a buyer because it received a part of someone else's swap", () => {
    const net = buildTokenNetwork(input([sellPlus]));
    const seller = net.nodes.get(party(sellPlus, "5mVij"))!;
    const other = net.nodes.get(party(sellPlus, "6Gfah"))!;
    expect(sellPlus.signers).not.toContain(other.id);
    expect(other.received > BigInt(0)).toBe(true);
    expect(other.bought).toBe(BigInt(0));
    expect(seller.sold).toBe(seller.sent);
  });

  it("counts nothing for an address that only passed tokens on, or for a program's account", () => {
    const net = buildTokenNetwork(input([passThrough, buy]));
    expect(net.nodes.get(party(passThrough, "signu"))).toMatchObject({ bought: BigInt(0), sold: BigInt(0), lastSwap: null });
    expect(net.nodes.get(POOL)).toMatchObject({ bought: BigInt(0), sold: BigInt(0) });
  });

  it("lists buyers and sellers by what their swaps left them with, the latest first", () => {
    const net = buildTokenNetwork(input([buy, sell, sellPlus, passThrough]));
    const { buyers, sellers } = net.swaps;
    expect(buyers.map((b) => b.id)).toEqual([party(buy, BUYER)]);
    expect(buyers[0].amount).toBe(sum(ofMint(buy)));
    expect(sellers.map((x) => x.id)).toEqual([TRADER, party(sellPlus, "5mVij")]);
    expect(sellers[0].last! >= sellers[1].last!).toBe(true);
  });

  it("still lists a buyer the picture has no room for, and says that it is not drawn", () => {
    const net = buildTokenNetwork(input([buy, sell, sellPlus], { cap: 1 }));
    const buyer = party(buy, BUYER);
    const { buyers, sellers } = net.swaps;
    expect(net.hidden).toBeGreaterThan(0);
    expect([...buyers, ...sellers].some((x) => !net.nodes.has(x.id))).toBe(true);
    expect(buyers.map((b) => b.id)).toEqual([buyer]);
    expect(sellers.map((x) => x.id)).toEqual([TRADER, party(sellPlus, "5mVij")]);
  });

  it("lists an address that bought and sold once, on the side that outweighs", () => {
    const net = buildTokenNetwork(input([buyAgain, sell]));
    const { buyers, sellers } = net.swaps;
    const bought = sum(ofMint(buyAgain));
    const sold = sum(ofMint(sell));
    expect(bought > sold).toBe(true);
    expect(buyers).toEqual([{ id: TRADER, amount: bought - sold, last: buyAgain.blockTime }]);
    expect(sellers).toEqual([]);
  });
});

describe("the trades of the loaded period, one by one", () => {
  it("lists every purchase and sale of its own, in the order they were loaded", () => {
    const net = buildTokenNetwork(input([buyAgain, sell, buy]));
    const { trades } = net.swaps;
    expect(trades.map((t) => t.sig)).toEqual([buyAgain.sig, sell.sig, buy.sig]);
    expect(trades.map((t) => t.side)).toEqual(["buy", "sell", "buy"]);
    expect(trades[0]).toEqual({ id: TRADER, side: "buy", amount: sum(ofMint(buyAgain)), at: buyAgain.blockTime, sig: buyAgain.sig });
    expect(trades[1]).toMatchObject({ id: TRADER, side: "sell", amount: sum(ofMint(sell)) });
  });

  it("leaves out burns, failed swaps and addresses that only passed tokens on", () => {
    expect(buildTokenNetwork(input([burn, failed, setup])).swaps.trades).toEqual([]);
    const passed = party(passThrough, "signu");
    expect(buildTokenNetwork(input([passThrough])).swaps.trades.some((t) => t.id === passed)).toBe(false);
  });

  it("adds up to what each address bought and sold", () => {
    const net = buildTokenNetwork(input([buyAgain, sell, buy, sellPlus]));
    for (const n of net.nodes.values()) {
      const own = net.swaps.trades.filter((t) => t.id === n.id);
      const of = (side: string) => own.filter((t) => t.side === side).reduce((x, t) => x + t.amount, BigInt(0));
      expect(of("buy")).toBe(n.bought);
      expect(of("sell")).toBe(n.sold);
    }
  });
});

describe("what the picture colours as bought and sold", () => {
  it("colours the line of a purchase from the pool to the wallet, and the wallet", () => {
    const net = buildTokenNetwork(input([buyAgain]));
    const buyer = net.swaps.buyers[0].id;
    expect(tradeOf(net.nodes.get(buyer)!)).toBe("buy");
    expect(edgeTrade(net, net.edges.get(`${POOL}>${buyer}`)!)).toBe("buy");
    expect(tradeOf(net.nodes.get(POOL)!)).toBeNull();
    expect(tradeOf(net.nodes.get(SNOWBALL)!)).toBeNull();
  });

  it("colours the line of a sale from the wallet to the pool, and the wallet", () => {
    const net = buildTokenNetwork(input([sell]));
    const seller = net.swaps.sellers[0].id;
    expect(tradeOf(net.nodes.get(seller)!)).toBe("sell");
    expect(edgeTrade(net, net.edges.get(`${seller}>${POOL}`)!)).toBe("sell");
  });

  it("leaves a burn and everything outside a swap uncoloured", () => {
    const burned = buildTokenNetwork(input([burn]));
    for (const e of burned.edges.values()) if (e.to === SNOWBALL) expect(edgeTrade(burned, e)).toBeNull();
    const plain = buildTokenNetwork(input([{ ...buyAgain, category: "transfer" }]));
    for (const e of plain.edges.values()) expect(edgeTrade(plain, e)).toBeNull();
    for (const n of plain.nodes.values()) expect(tradeOf(n)).toBeNull();
  });
});
