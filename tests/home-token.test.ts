import { describe, expect, it } from "vitest";
import { isCrowded } from "@/lib/token/labels";
import { EMBLEM_SHAPE } from "@/lib/agate/shape";
import { exampleShare, tokenFigureSize, tokenIllustration, tokenLabel, TOKEN_FIGURE_CAP, TOKEN_FIGURE_LAYOUT, TOKEN_FIGURE_WIDE_FROM } from "@/lib/home/token";
import { isSolanaAddress } from "@/lib/solana/validate";
import { stoneReach } from "@/lib/agate/ground";
import { detailFrom, fitMap } from "@/lib/token/camera";
import { layoutToken, TOKEN_COMPACT, TOKEN_DESKTOP } from "@/lib/token/layout";
import { buildTokenNetwork, transferSteps } from "@/lib/token/network";

const ZERO = BigInt(0);
/** How tall the picture stands beside its details, in pixels. The stylesheet sets it. */
const FIGURE_HEIGHT = 580;
const build = (cap: number) => {
  const ill = tokenIllustration();
  return { ill, net: buildTokenNetwork({ mint: ill.mint, txs: ill.txs, kinds: ill.kinds, holders: ill.holders, balances: ill.balances, cap }) };
};

describe("the token illustration on the home page", () => {
  it("is not a real token: no id in it is a Solana address", () => {
    const { ill, net } = build(TOKEN_FIGURE_CAP.desktop);
    expect(isSolanaAddress(ill.mint)).toBe(false);
    for (const id of net.nodes.keys()) expect(isSolanaAddress(id), id).toBe(false);
    for (const tx of ill.txs) expect(tx.sig).toMatch(/^illustration-/);
  });

  it("names everything it draws, and keeps figures to the shares the page calls examples", () => {
    const { ill, net } = build(TOKEN_FIGURE_CAP.desktop);
    for (const id of net.nodes.keys()) {
      const name = ill.names[id];
      expect(name, id).toBeDefined();
      expect(name.title.length, id).toBeGreaterThan(0);
      // A label has to fit next to a dot on a phone. The heading and the note are read beside the picture.
      expect(name.title.length, id).toBeLessThanOrEqual(18);
      expect(name.heading.length, id).toBeGreaterThan(name.title.length - 1);
      expect(name.note.length, id).toBeGreaterThan(20);
      // The example shares stand apart from the words, so the page can say what they are in one sentence.
      for (const text of [name.title, name.sub, name.heading, name.note]) expect(text, id).not.toMatch(/[0-9%$]/);
    }
  });

  it("has the parts a real token's picture has", () => {
    const { ill, net } = build(TOKEN_FIGURE_CAP.desktop);
    const nodes = [...net.nodes.values()];
    expect(nodes.filter((n) => n.tier === "core")).toHaveLength(1);
    expect(nodes.filter((n) => n.tier === "hub").length).toBeGreaterThanOrEqual(2);
    expect(nodes.filter((n) => n.tier === "holder").length).toBeGreaterThanOrEqual(3);
    expect(net.swaps.buyers.length).toBeGreaterThanOrEqual(5);
    expect(net.swaps.sellers.length).toBeGreaterThanOrEqual(2);
    expect(net.burned > ZERO).toBe(true);
    // A home page picture stays simple: nothing in it only passes tokens on.
    expect(nodes.filter((n) => n.passThrough && n.tier !== "holder")).toHaveLength(0);
    // Some of the wallets that traded hold the token now and some hold none, so both marks appear.
    const traded = nodes.filter((n) => n.tier === "active");
    expect(traded.some((n) => n.balance !== null && n.balance > ZERO)).toBe(true);
    expect(traded.some((n) => n.balance === ZERO)).toBe(true);
    expect(traded.every((n) => n.balance !== null)).toBe(true);
    expect(net.hidden).toBe(0);
    expect(ill.names[ill.mint].title).toBe(ill.symbol);
  });

  it("says of each wallet what the picture shows it doing", () => {
    const { ill, net } = build(TOKEN_FIGURE_CAP.desktop);
    for (const b of net.swaps.buyers) expect(`${ill.names[b.id].title} ${ill.names[b.id].sub}`, b.id).toMatch(/bought/i);
    for (const s of net.swaps.sellers) expect(`${ill.names[s.id].title} ${ill.names[s.id].sub}`, s.id).toMatch(/sold/i);
    for (const n of net.nodes.values()) {
      if (n.tier === "hub") expect(ill.kinds[n.id]).toBe("program-account");
      // A wallet that traded is labelled by what it did, in one or two words, with no second line.
      if (n.tier === "active") expect(ill.names[n.id].sub).toBe("");
    }
  });

  it("draws no address without a line: every large holder in it did something", () => {
    for (const size of ["desktop", "compact"] as const) {
      const { net } = build(TOKEN_FIGURE_CAP[size]);
      const joined = new Set([...net.edges.values()].flatMap((e) => [e.from, e.to]));
      for (const n of net.nodes.values()) expect(joined.has(n.id), `${size}: ${n.id}`).toBe(true);
    }
  });

  it("has few enough addresses that the map may name every one of them", () => {
    // A crowded map leaves the inside of the stone to its lines, and a name with no free place outside is dropped.
    for (const size of ["desktop", "compact"] as const) {
      const { net } = build(TOKEN_FIGURE_CAP[size]);
      expect(isCrowded(net.nodes.size), `${size}: ${net.nodes.size} addresses`).toBe(false);
    }
  });

  it("shows at every address what it holds, as the picture of a real token does", () => {
    for (const size of ["desktop", "compact"] as const) {
      const { ill, net } = build(TOKEN_FIGURE_CAP[size]);
      for (const n of net.nodes.values()) {
        const label = tokenLabel(ill, n);
        if (n.tier === "core") {
          expect(label).toEqual({ title: ill.symbol, sub: "" });
          expect(exampleShare(ill, n)).toBeNull();
        } else if (n.balance === ZERO) {
          expect(label, n.id).toEqual({ title: ill.names[n.id].title, sub: "Holds none" });
        } else {
          expect(label.title, n.id).toMatch(/^\d+(\.\d+)?%$/);
          expect(label.title, n.id).toBe(exampleShare(ill, n));
          // The second line says what it is or did.
          expect([ill.names[n.id].title, ill.names[n.id].sub], n.id).toContain(label.sub);
        }
      }
    }
    // The shares are the ones the addresses are drawn with: 180 of 1,000 million is 18 %.
    const { ill, net } = build(TOKEN_FIGURE_CAP.desktop);
    expect(tokenLabel(ill, net.nodes.get("pool")!)).toMatchObject({ title: "18%", sub: "A liquidity pool" });
    expect(tokenLabel(ill, net.nodes.get("holder-a")!)).toMatchObject({ title: "4.2%", sub: "Sold part of it" });
  });

  it("has one line with no pool at either end, and says what that line does not mean", () => {
    const { ill, net } = build(TOKEN_FIGURE_CAP.desktop);
    const wallet = (id: string) => ["holder", "active"].includes(net.nodes.get(id)!.tier);
    const direct = [...net.edges.values()].filter((e) => wallet(e.from) && wallet(e.to));
    expect(direct).toHaveLength(1);
    const [line] = direct;
    // The receiver took part in no swap, so it is neither a buyer nor a seller.
    expect(net.nodes.get(line.to)!.bought).toBe(ZERO);
    expect(ill.names[line.to].title).toMatch(/received/i);
    expect(ill.names[line.to].note).toMatch(/does not say|not that/i);
    // Both stand in the same part of the stone, so the line between them is short.
    const pos = layoutToken(net, EMBLEM_SHAPE, TOKEN_FIGURE_LAYOUT.desktop, tokenIllustration().supply);
    const a = pos.get(line.from)!;
    const b = pos.get(line.to)!;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(TOKEN_FIGURE_LAYOUT.desktop.rings.active * 0.8);
    // The small picture keeps it.
    const small = build(TOKEN_FIGURE_CAP.compact).net;
    expect(small.edges.has(line.id)).toBe(true);
  });

  it("keeps the large holders out of the top of the stone, where their labels would meet the pool's", () => {
    for (const size of ["desktop", "compact"] as const) {
      const { net } = build(TOKEN_FIGURE_CAP[size]);
      const pos = layoutToken(net, EMBLEM_SHAPE, TOKEN_FIGURE_LAYOUT[size], tokenIllustration().supply);
      const hubs = [...net.nodes.values()].filter((n) => n.tier === "hub");
      const top = hubs.reduce((a, b) => (pos.get(a.id)!.y < pos.get(b.id)!.y ? a : b));
      // The pool that traded most stands at the top. A label there is set above its address, in line with the pool's own.
      expect(Math.abs(pos.get(top.id)!.x), size).toBeLessThan(1);
      expect([...net.nodes.values()].filter((n) => n.tier === "holder" && n.hub === top.id), size).toHaveLength(0);
    }
  });

  it("splits the trading between the pools, so no part of the stone is crowded", () => {
    const { net } = build(TOKEN_FIGURE_CAP.desktop);
    const hubs = [...net.nodes.values()].filter((n) => n.tier === "hub");
    const around = (hub: string) => [...net.nodes.values()].filter((n) => n.hub === hub).length;
    for (const hub of hubs) {
      expect(around(hub.id), hub.id).toBeGreaterThanOrEqual(3);
      expect(around(hub.id), hub.id).toBeLessThanOrEqual(6);
      // One large holder alone would stand in the middle of its pool's part, in line with the pool and in the way
      // of its label. Two stand to either side of that line.
      const holders = [...net.nodes.values()].filter((n) => n.tier === "holder" && n.hub === hub.id).length;
      expect(holders % 2, `large holders around ${hub.id}`).toBe(0);
      const wallets = [...net.nodes.values()].filter((n) => n.tier === "active" && n.hub === hub.id).length;
      expect(wallets % 2, `wallets around ${hub.id}`).toBe(0);
    }
    // Every wallet trades with one pool only, so no line crosses the stone.
    for (const e of net.edges.values()) {
      const ends = [e.from, e.to].map((id) => net.nodes.get(id)!);
      const hub = ends.find((n) => n.tier === "hub");
      const other = ends.find((n) => n.tier !== "hub");
      if (hub && other && other.tier !== "core") expect(other.hub, e.id).toBe(hub.id);
    }
  });

  it("adds up as a supply", () => {
    const { ill } = build(TOKEN_FIGURE_CAP.desktop);
    const listed = ill.holders.reduce((s, h) => s + h.amount, ZERO);
    expect(listed < ill.supply).toBe(true);
    const held = ill.holders.filter((h) => h.programHeld).reduce((s, h) => s + h.amount, ZERO);
    const share = (v: bigint) => Number((v * BigInt(1_000_000)) / ill.supply) / 1_000_000;
    expect(ill.split.programHeld).toBeCloseTo(share(held), 6);
    expect(ill.split.wallets).toBeCloseTo(share(listed - held), 6);
    for (const v of Object.values(ill.balances)) expect(v !== undefined && v >= ZERO && v < ill.supply).toBe(true);
    // Largest first, as the list of the largest accounts is.
    for (let i = 1; i < ill.holders.length; i++) expect(ill.holders[i - 1].amount >= ill.holders[i].amount).toBe(true);
  });

  it("replays its transfers oldest first, and the same way every time", () => {
    const { net } = build(TOKEN_FIGURE_CAP.desktop);
    const steps = transferSteps(net);
    expect(steps.length).toBeGreaterThanOrEqual(12);
    for (let i = 1; i < steps.length; i++) expect(steps[i].slot).toBeGreaterThanOrEqual(steps[i - 1].slot);
    // The story opens with a purchase: tokens leave a pool.
    expect(net.nodes.get(steps[0].from)?.tier).toBe("hub");
    expect(steps[0].sig).toBe("illustration-01");
    const again = transferSteps(build(TOKEN_FIGURE_CAP.desktop).net);
    expect(again.map((s) => `${s.from}>${s.to}:${s.amount}`)).toEqual(steps.map((s) => `${s.from}>${s.to}:${s.amount}`));
  });

  it("keeps the small picture to fewer wallets and says nothing is missing from the large one", () => {
    expect(TOKEN_FIGURE_CAP.compact).toBeLessThan(TOKEN_FIGURE_CAP.desktop);
    const small = build(TOKEN_FIGURE_CAP.compact).net;
    const large = build(TOKEN_FIGURE_CAP.desktop).net;
    expect(small.hidden).toBeGreaterThan(0);
    expect(small.nodes.size + small.hidden).toBe(large.nodes.size);
    // The pools and the largest holders are in both.
    for (const n of large.nodes.values()) if (n.tier !== "active") expect(small.nodes.has(n.id), n.id).toBe(true);
  });

  it("says in words what every replayed transfer was", () => {
    const { ill, net } = build(TOKEN_FIGURE_CAP.desktop);
    const steps = transferSteps(net);
    for (const step of steps) {
      const says = ill.story[step.sig];
      expect(says, step.sig).toBeDefined();
      expect(says, step.sig).toMatch(/^[A-Z].*\.$/);
      expect(says, step.sig).not.toMatch(/[0-9%$]/);
    }
    // The sentence agrees with the transaction it stands for.
    for (const tx of ill.txs) {
      const says = ill.story[tx.sig];
      const signer = tx.signers[0];
      const got = tx.movements.filter((m) => m.to === signer).reduce((s, m) => s + BigInt(m.amount), ZERO);
      const gave = tx.movements.filter((m) => m.from === signer).reduce((s, m) => s + BigInt(m.amount), ZERO);
      if (tx.category === "burn") expect(says, tx.sig).toMatch(/burned/);
      else if (tx.category === "transfer") expect(says, tx.sig).toMatch(/sent/);
      else expect(says, tx.sig).toMatch(got > gave ? /bought|purchase/ : /sold/);
    }
    expect(Object.keys(ill.story).sort()).toEqual(ill.txs.map((t) => t.sig).sort());
  });

  it("fits a stone cut smaller than the explorer's, with room between all addresses", () => {
    const sizes = [
      ["desktop", TOKEN_DESKTOP],
      ["compact", TOKEN_COMPACT],
    ] as const;
    for (const [size, explorer] of sizes) {
      const o = TOKEN_FIGURE_LAYOUT[size];
      // The whole stone stands beside its explanation, so it is cut smaller. An address needs the same room as ever.
      expect(o.rings.active).toBeLessThan(explorer.rings.active);
      expect(o.spacing).toBe(explorer.spacing);
      expect(o.core).toBeLessThan(o.rings.hub - o.spacing);
      const { net } = build(TOKEN_FIGURE_CAP[size]);
      const pos = layoutToken(net, EMBLEM_SHAPE, o, tokenIllustration().supply);
      expect(pos.size).toBe(net.nodes.size);
      const all = [...pos.entries()];
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const d = Math.hypot(all[i][1].x - all[j][1].x, all[i][1].y - all[j][1].y);
          expect(d, `${size}: ${all[i][0]} and ${all[j][0]}`).toBeGreaterThanOrEqual(o.spacing * 1.5);
        }
      }
      // So few addresses stand in one row on each band.
      for (const [id, p] of all) if (p.ring !== "core") expect(p.radius, `${size}: ${id}`).toBeCloseTo(o.rings[p.ring], 6);
    }
  });

});

describe("which of the two pictures the home page draws", () => {
  it("draws the small one wherever the details stand under the picture, however wide that is", () => {
    expect(tokenFigureSize({ stacked: true, width: null })).toBe("compact");
    expect(tokenFigureSize({ stacked: true, width: 320 })).toBe("compact");
    expect(tokenFigureSize({ stacked: true, width: 696 })).toBe("compact");
  });

  it("draws the large one beside the details until the picture has been measured", () => {
    expect(tokenFigureSize({ stacked: false, width: null })).toBe("desktop");
  });

  it("draws the small one beside the details when the picture is too narrow for second lines", () => {
    expect(tokenFigureSize({ stacked: false, width: 447 })).toBe("compact");
    expect(tokenFigureSize({ stacked: false, width: 593 })).toBe("compact");
    expect(tokenFigureSize({ stacked: false, width: TOKEN_FIGURE_WIDE_FROM - 1 })).toBe("compact");
  });

  it("draws the large one from the width at which its second lines are shown", () => {
    expect(tokenFigureSize({ stacked: false, width: TOKEN_FIGURE_WIDE_FROM })).toBe("desktop");
    expect(tokenFigureSize({ stacked: false, width: 972 })).toBe("desktop");
  });

  it("sets that width where the camera first draws the large picture with second lines", () => {
    const { net } = build(TOKEN_FIGURE_CAP.desktop);
    const positions = layoutToken(net, EMBLEM_SHAPE, TOKEN_FIGURE_LAYOUT.desktop, tokenIllustration().supply);
    const reach = stoneReach(EMBLEM_SHAPE, TOKEN_FIGURE_LAYOUT.desktop.core, positions.values());
    const scaleAt = (width: number) => fitMap({ w: width, h: FIGURE_HEIGHT }, reach, false)!.z;
    expect(scaleAt(TOKEN_FIGURE_WIDE_FROM)).toBeGreaterThanOrEqual(detailFrom(net.nodes.size));
    // And not much earlier: a picture 40 pixels narrower would already lose them.
    expect(scaleAt(TOKEN_FIGURE_WIDE_FROM - 40)).toBeLessThan(detailFrom(net.nodes.size));
  });

  it("draws the small picture with second lines at every width it is used at beside the details", () => {
    const { net } = build(TOKEN_FIGURE_CAP.compact);
    const positions = layoutToken(net, EMBLEM_SHAPE, TOKEN_FIGURE_LAYOUT.compact, tokenIllustration().supply);
    const reach = stoneReach(EMBLEM_SHAPE, TOKEN_FIGURE_LAYOUT.compact.core, positions.values());
    // 394 pixels is what a window just too wide for a phone's layout leaves beside the details.
    for (const width of [394, 447, 560, 593, TOKEN_FIGURE_WIDE_FROM - 1]) {
      expect(fitMap({ w: width, h: FIGURE_HEIGHT }, reach, false)!.z, String(width)).toBeGreaterThanOrEqual(detailFrom(net.nodes.size));
    }
  });
});
