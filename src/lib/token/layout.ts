import { bandRadius, type StoneShape } from "../agate/shape";
import type { TokenNetwork, TokenNode } from "./network";

/**
 * Places a token's network as one cut stone.
 *
 * The token is the core. Three bands lie around it, each following the outline
 * of the stone: accounts a program controls nearest the core, then the owners
 * of the largest accounts, then every other address that moved the token.
 * Each program account gets a part of the stone, wide enough for the addresses
 * that traded with it, so most lines run outwards like roots and stay short.
 */

export interface TokenLayoutOptions {
  /** Radius of the core stone. */
  core: number;
  /** Radius of each band, before the outline of the stone bends it. */
  rings: { hub: number; holder: number; active: number };
  /** Room one address needs on its band. A band that gets tighter is drawn in several rows. */
  spacing: number;
}

export const TOKEN_DESKTOP: TokenLayoutOptions = { core: 46, rings: { hub: 132, holder: 232, active: 326 }, spacing: 26 };
export const TOKEN_COMPACT: TokenLayoutOptions = { core: 30, rings: { hub: 76, holder: 126, active: 172 }, spacing: 17 };

export interface Placed {
  x: number;
  y: number;
  /** Direction from the core, radians. */
  angle: number;
  /** Radius of its row, before the outline of the stone bends it. */
  radius: number;
  ring: "core" | "hub" | "holder" | "active";
}

/**
 * How large an address is drawn. Its area grows with its share of the supply. An address whose balance was not
 * read, or that holds next to nothing, gets the smallest mark. An account a program controls is a square and
 * stands on the narrow band, so it grows less.
 */
export function markRadius(n: TokenNode, supply: bigint | null, o: TokenLayoutOptions): number {
  const hub = n.tier === "hub";
  const unit = o.core / TOKEN_DESKTOP.core;
  const least = hub ? 7.4 : 4.3;
  if (n.balance === null || supply === null || supply <= ZERO) return least * unit;
  const share = Math.min(1, Number((n.balance * BigInt(1_000_000)) / supply) / 1_000_000);
  const r = hub ? 3.6 + 27 * Math.sqrt(share) : 3.6 + 46 * Math.sqrt(share);
  return Math.min(hub ? 17 : 25, Math.max(least, r)) * unit;
}

const TAU = Math.PI * 2;
const ZERO = BigInt(0);

const byId = (a: TokenNode, b: TokenNode) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const bigDesc = (a: bigint, b: bigint) => (a === b ? 0 : a > b ? -1 : 1);

/** `supply` in base units. With it, an address that holds much gets the room its larger mark needs. */
export function layoutToken(net: TokenNetwork, shape: StoneShape, o: TokenLayoutOptions, supply: bigint | null = null): Map<string, Placed> {
  const pos = new Map<string, Placed>();
  pos.set(net.mint, { x: 0, y: 0, angle: 0, radius: 0, ring: "core" });

  const place = (id: string, angle: number, radius: number, ring: Placed["ring"]) => {
    const r = radius * bandRadius(shape, 1, angle);
    pos.set(id, { x: Math.cos(angle) * r, y: Math.sin(angle) * r, angle, radius, ring });
  };

  const hubs = [...net.nodes.values()]
    .filter((n) => n.tier === "hub")
    .sort((a, b) => bigDesc(a.received + a.sent, b.received + b.sent) || bigDesc(a.balance ?? ZERO, b.balance ?? ZERO) || byId(a, b));
  const hubIds = new Set(hubs.map((h) => h.id));

  const members = new Map<string | null, TokenNode[]>();
  for (const n of net.nodes.values()) {
    if (n.tier !== "holder" && n.tier !== "active") continue;
    const key = n.hub && hubIds.has(n.hub) ? n.hub : null;
    const list = members.get(key);
    if (list) list.push(n);
    else members.set(key, [n]);
  }

  const groups: { hub: TokenNode | null; list: TokenNode[] }[] = hubs.map((hub) => ({ hub, list: members.get(hub.id) ?? [] }));
  const free = members.get(null);
  if (free) groups.push({ hub: null, list: free });
  if (groups.length === 0) return pos;

  /** The part of a band an address takes, in the same measure as `spacing`. */
  const roomOf = (n: TokenNode) => Math.max(o.spacing, 2.3 * markRadius(n, supply, o));
  const roomOfAll = (list: TokenNode[]) => list.reduce((s, n) => s + roomOf(n), 0);

  const stagger = o.spacing * 0.9;
  // Rows the band of the largest owners can take before it reaches the band outside it.
  const holderRows = Math.max(1, Math.floor((o.rings.active - o.rings.holder - o.spacing * 0.7) / stagger) + 1);

  const spread = (list: TokenNode[], a0: number, a1: number, radius: number, maxRows: number, ring: Placed["ring"]) => {
    const n = list.length;
    if (n === 0) return;
    const span = a1 - a0;
    const taken = roomOfAll(list);
    // Empty places are as wide as the narrowest one.
    const rowsFor = (slots: number) => Math.min(maxRows, Math.max(1, Math.ceil((taken + (slots - n) * o.spacing) / Math.max(span * radius, 1e-6))));
    let rows = rowsFor(n);
    let slots = n;
    // A full turn meets itself. Unless the rows come out even, the last address lands in the first one's row,
    // right next to it. Empty places at the seam make them come out even.
    if (span >= TAU - 1e-9) {
      for (let round = 0; round < 8 && rows > 1; round++) {
        slots = Math.ceil(n / rows) * rows;
        const needed = rowsFor(slots);
        if (needed <= rows) break;
        rows = needed;
      }
    }
    const whole = taken + (slots - n) * o.spacing;
    let before = 0;
    list.forEach((node, i) => {
      const room = roomOf(node);
      place(node.id, a0 + (span * (before + room / 2)) / whole, radius + (i % rows) * stagger, ring);
      before += room;
    });
  };

  // Every part is as wide as its share of the addresses, and never narrower than what it has to hold.
  const least = groups.map((g) => {
    const listed = roomOfAll(g.list.filter((n) => n.tier === "holder"));
    // Program accounts in narrow parts stand in two rows, so each needs less than its full room.
    return Math.max((0.75 * o.spacing) / o.rings.hub, listed / (o.rings.holder * holderRows));
  });
  // A program account nobody traded with directly, such as a step of a route, gets no more than that.
  const width = fitWidths(
    groups.map((g) => (g.list.length > 0 ? 1.6 + g.list.length : 0.2)),
    least,
  );

  // The busiest hub stands at the top, the others follow clockwise.
  let cursor = -Math.PI / 2 - width[0] / 2;
  groups.forEach((g, i) => {
    const a0 = cursor;
    const a1 = cursor + width[i];
    cursor = a1;
    if (g.hub) {
      // Hubs in narrow parts alternate between two rows, so neighbours never touch.
      const tight = groups.length > 1 && width[i] * o.rings.hub < o.spacing * 1.2;
      place(g.hub.id, (a0 + a1) / 2, o.rings.hub + (tight && i % 2 === 1 ? stagger : 0), "hub");
    }
    const pad = groups.length > 1 ? Math.min(width[i] * 0.08, 0.14) : 0;
    const listed = g.list.filter((n) => n.tier === "holder").sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || byId(a, b));
    const others = g.list
      .filter((n) => n.tier === "active")
      .sort((a, b) => (b.last ?? 0) - (a.last ?? 0) || bigDesc(a.received + a.sent, b.received + b.sent) || byId(a, b));
    spread(listed, a0 + pad, a1 - pad, o.rings.holder, holderRows, "holder");
    spread(others, a0 + pad, a1 - pad, o.rings.active, Infinity, "active");
  });

  return pos;
}

/**
 * Shares of a full turn in proportion to `weight`, with none below its `least`.
 * When the minimums alone do not fit, every part gets the same width.
 */
function fitWidths(weight: number[], least: number[]): number[] {
  const n = weight.length;
  if (least.reduce((s, v) => s + v, 0) >= TAU) return weight.map(() => TAU / n);
  const width = new Array<number>(n).fill(0);
  const fixed = new Array<boolean>(n).fill(false);
  for (let round = 0; round <= n; round++) {
    let room = TAU;
    let total = 0;
    for (let i = 0; i < n; i++) {
      if (fixed[i]) room -= least[i];
      else total += weight[i];
    }
    let changed = false;
    for (let i = 0; i < n; i++) {
      if (fixed[i]) {
        width[i] = least[i];
        continue;
      }
      width[i] = (room * weight[i]) / total;
      if (width[i] < least[i]) {
        fixed[i] = true;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return width;
}
