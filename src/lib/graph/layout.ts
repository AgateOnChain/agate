import { stonePlace } from "../agate/ground";
import { bandRadius, seedOf, stoneShape, type StoneShape } from "../agate/shape";
import type { Graph, GNode } from "./model";

/**
 * Places nodes in world coordinates with the focus at the origin.
 *
 * The focus is the crystal of a cut stone, and its counterparties stand at the
 * edge of that stone: sources on its left side, destinations on its right, so the
 * picture reads like the flow, in on the left, out on the right. What lies beyond
 * a counterparty the reader opened fans out next to the stone, in the same order.
 * A node keeps its position once it has one. Opening another node only adds
 * new positions, it never moves what is already on screen.
 */

export interface Point {
  x: number;
  y: number;
}

export interface LayoutOptions {
  /** Vertical distance between neighbouring counterparties. */
  gap: number;
  /** From the focus to the edge of its stone, and from an opened address to its counterparties. */
  reach: number;
  /** Radius of the crystal in the middle. */
  core: number;
  /** Space kept free for a label next to each node. */
  labelWidth: number;
}

export const DESKTOP_LAYOUT: LayoutOptions = { gap: 46, reach: 262, core: 46, labelWidth: 196 };
export const COMPACT_LAYOUT: LayoutOptions = { gap: 44, reach: 132, core: 30, labelWidth: 112 };

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** From an address at the edge of the stone to its name beside the rim, for a desktop core. */
const RIM_ROOM = 58;
/** The edge is used up to this height, as a share of its radius. Above and below it stay free. */
const EDGE_HEIGHT = 0.94;

/** The room of a node and the name beside it. `rim` is the way from the node to its name. */
function boxOf(p: Point, side: -1 | 1, o: LayoutOptions, rim = 0): Box {
  const pad = 14;
  const out = o.labelWidth + rim;
  return side === 1
    ? { x0: p.x - pad, y0: p.y - o.gap / 2 + 2, x1: p.x + out, y1: p.y + o.gap / 2 - 2 }
    : { x0: p.x - out, y0: p.y - o.gap / 2 + 2, x1: p.x + pad, y1: p.y + o.gap / 2 - 2 };
}

/** The point at height `y` on a band of the stone. */
function onEdge(shape: StoneShape, radius: number, y: number, side: -1 | 1): Point {
  let theta = 0;
  let r = radius;
  // The outline bends the band, so the direction and the distance are found together.
  for (let i = 0; i < 12; i++) {
    const lift = Math.asin(Math.min(0.995, Math.max(-0.995, y / r)));
    theta = side === 1 ? lift : Math.PI - lift;
    r = radius * bandRadius(shape, 1, theta);
  }
  return { x: Math.cos(theta) * r, y: Math.sin(theta) * r };
}

/** The nearest and the farthest row of counterparties at the edge of the stone, as radii before the outline bends them. Null while there are none. */
export function focusRows(graph: Graph, pos: Map<string, Point>): [number, number] | null {
  const shape = stoneShape(seedOf(graph.focus));
  let rows: [number, number] | null = null;
  for (const n of graph.nodes.values()) {
    const p = n.depth === 1 ? pos.get(n.id) : undefined;
    if (!p) continue;
    const r = stonePlace(shape, p.x, p.y);
    rows = rows ? [Math.min(rows[0], r), Math.max(rows[1], r)] : [r, r];
  }
  return rows;
}

/** Vertical distance in a fan of `n`. A handful of counterparties spreads out more, so a short fan still reads as roots, not as a bundle. */
const fanGap = (n: number, o: LayoutOptions) => (n > 1 ? Math.min(o.gap * 2.4, Math.max(o.gap, (o.gap * 7) / (n - 1))) : o.gap);

const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/**
 * Order that puts the heaviest node in the middle and lighter ones
 * alternately above and below, so the thickest roots are the shortest.
 */
function centreOut<T>(sorted: T[]): T[] {
  const out: T[] = new Array(sorted.length);
  const mid = Math.floor((sorted.length - 1) / 2);
  sorted.forEach((item, i) => {
    const step = Math.ceil(i / 2);
    const index = i % 2 === 1 ? mid + step : mid - step;
    out[index] = item;
  });
  return out.filter((x) => x !== undefined);
}

export function layoutGraph(graph: Graph, previous: Map<string, Point>, o: LayoutOptions): Map<string, Point> {
  const pos = new Map<string, Point>();
  pos.set(graph.focus, { x: 0, y: 0 });

  // Keep every position that still belongs to a node in the graph.
  for (const [id, p] of previous) if (graph.nodes.has(id) && id !== graph.focus) pos.set(id, p);

  const shape = stoneShape(seedOf(graph.focus));
  const rim = (RIM_ROOM * o.core) / DESKTOP_LAYOUT.core;
  const rows = focusRows(graph, pos);
  const taken: Box[] = [];
  for (const [id, p] of pos) {
    const n = graph.nodes.get(id)!;
    if (n.depth > 0) taken.push(boxOf(p, n.side, o, n.depth === 1 ? rim : 0));
  }

  // Parents in the order they were reached, so a fan is placed before the fans that hang off it.
  const byParent = new Map<string, GNode[]>();
  for (const n of graph.nodes.values()) {
    if (!n.parent) continue;
    let list = byParent.get(n.parent);
    if (!list) byParent.set(n.parent, (list = []));
    list.push(n);
  }
  const parents = [...byParent.keys()].sort((a, b) => (graph.nodes.get(a)?.depth ?? 0) - (graph.nodes.get(b)?.depth ?? 0));

  const inOrder = (list: GNode[]) => list.sort((a, b) => Number(a.kind === "more") - Number(b.kind === "more") || b.weight - a.weight || (a.id < b.id ? -1 : 1));

  // The counterparties of the focus, on the edge of the stone. The fuller side decides how large it is.
  const ring = (byParent.get(graph.focus) ?? []).filter((n) => !pos.has(n.id));
  if (!rows) {
    const sides = ([-1, 1] as const).map((side) => ({ side, list: inOrder(ring.filter((n) => n.side === side)) }));
    const tallest = Math.max(...sides.map(({ list }) => (list.length - 1) * fanGap(list.length, o)));
    // The outline can pull the stone in by a tenth where the fan is tallest.
    const radius = Math.max(o.reach, tallest / 2 / EDGE_HEIGHT / 0.9);
    for (const { side, list } of sides) {
      const ordered = [...centreOut(list.filter((n) => n.kind !== "more")), ...list.filter((n) => n.kind === "more")];
      const gap = fanGap(ordered.length, o);
      ordered.forEach((n, i) => {
        const p = onEdge(shape, radius, (i - (ordered.length - 1) / 2) * gap, side);
        pos.set(n.id, p);
        taken.push(boxOf(p, side, o, rim));
      });
    }
  } else {
    // Late arrivals take the free places nearest the middle of their side, then a second row outside the first.
    for (const n of inOrder(ring)) {
      let found: Point | null = null;
      for (let row = 0; !found; row++) {
        const radius = rows[0] + row * o.gap * 0.8;
        const steps = Math.floor((radius * EDGE_HEIGHT * 0.9) / (o.gap / 2));
        for (let step = 0; step <= steps * 2 && !found; step++) {
          const y = ((step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * o.gap) / 2;
          const p = onEdge(shape, radius, y, n.side);
          // Names of a full row are left out where they would collide. The marks themselves never do.
          const free = row < 2 ? !taken.some((t) => overlaps(boxOf(p, n.side, o, rim), t)) : ring.every((m) => !pos.has(m.id) || Math.hypot(pos.get(m.id)!.x - p.x, pos.get(m.id)!.y - p.y) > o.gap * 0.6);
          if (free) found = p;
        }
      }
      pos.set(n.id, found);
      taken.push(boxOf(found, n.side, o, rim));
    }
  }

  for (const parentId of parents) {
    const parent = graph.nodes.get(parentId);
    const origin = pos.get(parentId);
    if (!parent || !origin || parent.depth === 0) continue;
    for (const side of [-1, 1] as const) {
      const all = byParent.get(parentId)!.filter((n) => n.side === side);
      const fresh = all.filter((n) => !pos.has(n.id));
      if (fresh.length === 0) continue;

      inOrder(fresh);
      const more = fresh.filter((n) => n.kind === "more");
      const ordered = [...centreOut(fresh.filter((n) => n.kind !== "more")), ...more];
      const n = ordered.length;
      const gap = fanGap(n, o);
      const height = (n - 1) * gap;
      // From the edge of the stone the way leads past the rim and the names beside it.
      const reach = o.reach * 0.82 + (parent.depth === 1 ? rim : 0);
      const scale = o.reach / DESKTOP_LAYOUT.reach;

      // Slots already used by siblings placed earlier (after a filter change or a second page).
      const place = (shiftY: number, shiftX: number): { points: Point[]; boxes: Box[] } => {
        const points: Point[] = [];
        const boxes: Box[] = [];
        ordered.forEach((_, i) => {
          const y = origin.y + shiftY + i * gap - height / 2;
          // A shallow arc: the middle of the fan reaches furthest. On a narrow screen the arc is as much
          // flatter as the roots are shorter, so the picture keeps its proportions.
          const rel = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
          const bulge = (1 - rel * rel) * Math.min(70, 12 + n * 6) * scale;
          const stagger = i % 2 === 0 ? 0 : 22 * scale;
          const x = origin.x + side * (reach + shiftX + bulge - stagger);
          const p = { x, y };
          points.push(p);
          boxes.push(boxOf(p, side, o));
        });
        return { points, boxes };
      };

      let best = place(0, 0);
      const collides = (c: { boxes: Box[] }) => c.boxes.some((b) => taken.some((t) => overlaps(b, t)));
      if (collides(best)) {
        search: for (let ring = 0; ring < 6; ring++) {
          for (let step = 0; step <= 14; step++) {
            for (const sign of step === 0 ? [1] : [1, -1]) {
              const candidate = place(sign * step * o.gap, ring * (o.labelWidth * 0.6));
              if (!collides(candidate)) {
                best = candidate;
                break search;
              }
            }
          }
        }
      }
      ordered.forEach((node, i) => {
        pos.set(node.id, best.points[i]);
        taken.push(best.boxes[i]);
      });
    }
  }
  return pos;
}

/** A layout together with what it was made for, so that the next one can start from it. */
export interface Laid {
  graph: Graph | null;
  options: LayoutOptions | null;
  positions: Map<string, Point>;
}

export const NOTHING_LAID: Laid = { graph: null, options: null, positions: new Map() };

/**
 * The layout for `graph`, given the one before it.
 *
 * While the same address stays open in the same layout, every node already placed keeps its place,
 * so opening a counterparty never moves what the reader is looking at. A different address or a
 * different layout starts from nothing. So does `rebalance`: the explorer asks for it while only the
 * focus is open, when its fan still fills in as history arrives.
 *
 * It returns `previous` itself when nothing changed, which lets a caller compare by identity.
 */
export function layoutAfter(previous: Laid, graph: Graph, o: LayoutOptions, rebalance: boolean): Laid {
  if (previous.graph === graph && previous.options === o) return previous;
  const keep = !rebalance && previous.options === o && previous.graph?.focus === graph.focus;
  return { graph, options: o, positions: layoutGraph(graph, keep ? previous.positions : new Map(), o) };
}
