import type { Graph, GNode } from "./model";

/**
 * Places nodes in world coordinates with the focus at the origin.
 *
 * Sources sit to the left of the node they feed, destinations to the right,
 * so the picture reads like the flow: in on the left, out on the right.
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
  /** Horizontal distance from an expanded node to its counterparties. */
  reach: number;
  /** Space kept free for a label next to each node. */
  labelWidth: number;
}

export const DESKTOP_LAYOUT: LayoutOptions = { gap: 46, reach: 268, labelWidth: 196 };
export const COMPACT_LAYOUT: LayoutOptions = { gap: 44, reach: 150, labelWidth: 112 };

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function boxOf(p: Point, side: -1 | 1, o: LayoutOptions): Box {
  const pad = 14;
  return side === 1
    ? { x0: p.x - pad, y0: p.y - o.gap / 2 + 2, x1: p.x + o.labelWidth, y1: p.y + o.gap / 2 - 2 }
    : { x0: p.x - o.labelWidth, y0: p.y - o.gap / 2 + 2, x1: p.x + pad, y1: p.y + o.gap / 2 - 2 };
}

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

  const taken: Box[] = [];
  for (const [id, p] of pos) {
    const n = graph.nodes.get(id)!;
    taken.push(boxOf(p, n.depth === 0 ? 1 : n.side, o));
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

  for (const parentId of parents) {
    const parent = graph.nodes.get(parentId);
    const origin = pos.get(parentId);
    if (!parent || !origin) continue;
    for (const side of [-1, 1] as const) {
      const all = byParent.get(parentId)!.filter((n) => n.side === side);
      const fresh = all.filter((n) => !pos.has(n.id));
      if (fresh.length === 0) continue;

      fresh.sort((a, b) => Number(a.kind === "more") - Number(b.kind === "more") || b.weight - a.weight || (a.id < b.id ? -1 : 1));
      const more = fresh.filter((n) => n.kind === "more");
      const ordered = [...centreOut(fresh.filter((n) => n.kind !== "more")), ...more];
      const n = ordered.length;
      // A handful of counterparties spreads out more, so a short fan still reads as roots, not as a bundle.
      const gap = n > 1 ? Math.min(o.gap * 2.4, Math.max(o.gap, (o.gap * 7) / (n - 1))) : o.gap;
      const height = (n - 1) * gap;
      const reach = parent.depth === 0 ? o.reach : o.reach * 0.82;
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

export function boundsOf(pos: Map<string, Point>, o: LayoutOptions): Box {
  let x0 = -60;
  let y0 = -60;
  let x1 = 60;
  let y1 = 60;
  for (const p of pos.values()) {
    x0 = Math.min(x0, p.x - (p.x < 0 ? o.labelWidth : 24));
    x1 = Math.max(x1, p.x + (p.x > 0 ? o.labelWidth : 24));
    y0 = Math.min(y0, p.y - o.gap * 0.7);
    y1 = Math.max(y1, p.y + o.gap * 0.7);
  }
  return { x0, y0, x1, y1 };
}
