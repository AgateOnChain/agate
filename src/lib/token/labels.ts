/**
 * Where a label of the token map may stand.
 *
 * A label stands on the far side of its address, seen from the token: beside an
 * address that is left or right of the token, above or below one that is over or
 * under it. The map never lets a label cover another label or another address, so
 * a label whose place is taken would not be drawn at all. Instead it has a short
 * list of places, best first, and takes the first one that is free.
 *
 * The inside of the stone, between an address and the token, is where the lines
 * run. A label goes there only on a map with few addresses, and only when nothing
 * on the far side is free.
 */

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface LabelChoice {
  /** Beside the address. Otherwise above or below it. */
  side: boolean;
  /** The title alone, or the title with its second line. */
  lines: 1 | 2;
  /** Between the address and the token, instead of on the far side. */
  near?: true;
  /** This many lines farther from the address than usual, with a short line that leads there. */
  out?: 1 | 2;
}

export interface LabelAsk {
  /** The address on screen. */
  x: number;
  y: number;
  /** Direction from the token to the address. */
  ux: number;
  uy: number;
  /** Distance from the middle of the address to its label. */
  gap: number;
  /** Width of the widest line, as it will be drawn. */
  width: number;
  /** Width of the view. A centred label is kept inside it. */
  viewWidth: number;
}

export interface LabelSpot {
  /** The room the label takes, a little wider than its text. */
  box: Box;
  /** Where the text is anchored: its edge or its middle in x, the middle of the label in y. */
  x: number;
  y: number;
  align: "left" | "right" | "center";
}

/** What a label asks for. */
export interface LabelWish {
  /** The label has a second line, and the map is drawn large enough to show it. */
  twoLines: boolean;
  /** The label the reader points at. It has one place. */
  fixed?: boolean;
  /** The map is crowded: the inside of the stone is left to the lines. */
  crowded?: boolean;
  /** One of the largest owners. They stand in a row on the dark inside of the stone, and their shares do too. */
  holder?: boolean;
  /** The share of this owner goes to the far side first. See `farSide`. */
  far?: boolean;
}

/** From this lean to the left or right on, a label stands beside its address. */
const BESIDE_FROM = 0.4;
/** Up to this lean, a holder's neighbours stand left and right of it, so there is room above and below them. */
const STACKED_UP_TO = 0.75;
/** Two owners next to each other stand in different rows when their distances from the token differ by more, in pixels. */
const ROW_STEP = 6;
const HALF_HEIGHT = { 1: 8, 2: 15 } as const;

/** From this many addresses on, the token included, a map counts as crowded. */
export const CROWDED_FROM = 25;

export function isCrowded(addresses: number): boolean {
  return addresses >= CROWDED_FROM;
}

/**
 * The places a label may take, best first. It keeps to the far side of its address, and it changes
 * sides before it gives up its second line. Where the map has few addresses, the last places are
 * between the address and the token. A label the reader points at has one place only: it is drawn
 * on a plate over whatever is there, and must not jump while the pointer rests on it.
 */
export function labelChoices(ux: number, wish: LabelWish): LabelChoice[] {
  const side = Math.abs(ux) >= BESIDE_FROM;
  if (wish.fixed) return [{ side, lines: wish.twoLines ? 2 : 1 }];
  const far = (n: 1 | 2): LabelChoice[] => [
    { side, lines: n },
    { side: !side, lines: n },
  ];
  const near = (n: 1 | 2): LabelChoice => ({ side: false, lines: n, near: true });
  const sizes: (1 | 2)[] = wish.twoLines ? [2, 1] : [1];
  if (wish.holder) {
    const farther: LabelChoice[] = Math.abs(ux) > STACKED_UP_TO ? [] : [{ side: false, lines: 1, near: true, out: 1 }, { side: false, lines: 1, out: 1 }];
    if (farther.length > 0 && wish.far) farther.reverse();
    if (farther.length > 0) farther.push({ side: false, lines: 1, near: true, out: 2 });
    const near = (n: 1 | 2) => far(n).map((c): LabelChoice => ({ ...c, near: true }));
    return [...sizes.flatMap((n) => (wish.far ? [...far(n), ...near(n)] : [...near(n), ...far(n)])), ...farther];
  }
  return [...sizes.flatMap(far), ...(wish.crowded ? [] : sizes.map(near))];
}

/**
 * Which of the largest owners show their share on the far side. Over and under the token they stand closer
 * together than a share is wide, so every other share goes to the far side. Where they stand in two rows, the
 * shares of the outer row do, and those of the inner row stay inside.
 */
export function farSide(owners: { id: string; ux: number; uy: number; distance: number }[]): Set<string> {
  const out = new Set<string>();
  for (const below of [true, false]) {
    const row = owners.filter((o) => Math.abs(o.ux) <= STACKED_UP_TO && o.uy >= 0 === below).sort((a, b) => a.ux - b.ux);
    // The one straight over or under the token has the token's name on its near side.
    const middle = row.reduce((best, o, i) => (Math.abs(o.ux) < Math.abs(row[best].ux) ? i : best), 0);
    row.forEach((o, i) => {
      const beside = [row[i - 1], row[i + 1]].filter((x) => x !== undefined);
      const step = beside.length === 0 ? 0 : o.distance - beside.reduce((s, x) => s + x.distance, 0) / beside.length;
      if (Math.abs(step) > ROW_STEP ? step > 0 : (i - middle) % 2 === 0) out.add(o.id);
    });
  }
  return out;
}

export function labelSpot(ask: LabelAsk, choice: LabelChoice): LabelSpot {
  const half = HALF_HEIGHT[choice.lines];
  if (choice.side) {
    const right = ask.ux >= 0 !== !!choice.near;
    const x = ask.x + (right ? ask.gap : -ask.gap);
    const box = right ? { x0: x - 2, y0: ask.y - half, x1: x + ask.width + 4, y1: ask.y + half } : { x0: x - ask.width - 4, y0: ask.y - half, x1: x + 2, y1: ask.y + half };
    return { box, x, y: ask.y, align: right ? "left" : "right" };
  }
  const x = Math.min(ask.viewWidth - ask.width / 2 - 6, Math.max(ask.width / 2 + 6, ask.x));
  // Away from the token, or towards it for the place of last resort.
  const away = (ask.uy >= 0 ? 1 : -1) * (choice.near ? -1 : 1);
  const y = ask.y + away * (ask.gap - 1 + half);
  return { box: { x0: x - ask.width / 2 - 3, y0: y - half, x1: x + ask.width / 2 + 3, y1: y + half }, x, y, align: "center" };
}

/**
 * Which of its places a label takes, as an index into the list, or -1 for none. On the far side the
 * first free place that holds the whole text wins, then the first free place where the text is cut
 * short. A shortened label there is still better than a whole one among the lines, so the places
 * between the address and the token come after all of these, in the same order.
 */
export function firstFit(places: { free: boolean; whole: boolean; near?: boolean }[]): number {
  const among = (near: boolean): number => {
    const whole = places.findIndex((p) => p.free && p.whole && !!p.near === near);
    return whole >= 0 ? whole : places.findIndex((p) => p.free && !!p.near === near);
  };
  const far = among(false);
  return far >= 0 ? far : among(true);
}

export interface RayChoice {
  /** Length of the line. Below zero it runs towards the token. */
  by: number;
  /** How far the line leans away from the ray, as an angle. */
  lean: number;
}

/** Where a share may stand when every place next to its address is taken: straight lines first, short ones first. */
export function rayChoices(): RayChoice[] {
  return [0, 0.45, -0.45, 0.85, -0.85].flatMap((lean) => [12, 24, 36, 50, 64, 80].flatMap((d) => [-d, d]).map((by) => ({ by, lean })));
}

export interface Line {
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/**
 * A label at the end of a line, on the ray that runs from the token through the address, or leaning to its
 * side. It is the way out where the largest owners stand close together.
 */
export function raySpot(ask: { x: number; y: number; ux: number; uy: number; from: number; width: number }, choice: RayChoice): { spot: LabelSpot; line: Line } {
  const { by, lean } = choice;
  const ux = ask.ux * Math.cos(lean) - ask.uy * Math.sin(lean);
  const uy = ask.ux * Math.sin(lean) + ask.uy * Math.cos(lean);
  const towards = by < 0 ? -1 : 1;
  const at = (d: number) => ({ x: ask.x + ux * towards * d, y: ask.y + uy * towards * d });
  const end = ask.from + Math.abs(by);
  const halfW = ask.width / 2 + 3;
  const halfH = HALF_HEIGHT[1];
  // From the middle of the box to its edge, along the ray.
  const reach = Math.min(Math.abs(ux) > 0 ? halfW / Math.abs(ux) : Infinity, Math.abs(uy) > 0 ? halfH / Math.abs(uy) : Infinity);
  const { x, y } = at(end + 2 + reach);
  return { spot: { box: { x0: x - halfW, y0: y - halfH, x1: x + halfW, y1: y + halfH }, x, y, align: "center" }, line: { from: at(ask.from), to: at(end) } };
}

/** Whether two lines cross each other. */
export function meet(a: Line, b: Line): boolean {
  const side = (l: Line, p: { x: number; y: number }) => (l.to.x - l.from.x) * (p.y - l.from.y) - (l.to.y - l.from.y) * (p.x - l.from.x);
  return side(a, b.from) * side(a, b.to) < 0 && side(b, a.from) * side(b, a.to) < 0;
}

/** Whether the straight line between two points runs through a box. */
export function crosses(a: { x: number; y: number }, b: { x: number; y: number }, box: Box): boolean {
  // The part of the line, from 0 at `a` to 1 at `b`, that lies between both pairs of sides.
  let from = 0;
  let to = 1;
  for (const [start, step, low, high] of [
    [a.x, b.x - a.x, box.x0, box.x1],
    [a.y, b.y - a.y, box.y0, box.y1],
  ]) {
    if (step === 0) {
      if (start < low || start > high) return false;
      continue;
    }
    const t0 = (low - start) / step;
    const t1 = (high - start) / step;
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  return from <= to;
}

/**
 * Labels take their places one after the other, so an early one can take the only place a later one had.
 * Whoever was left out chooses first in the next round. The round that left out the least wins, the
 * earliest of them where several did, and a round that left out nobody is the last. `weight` says how
 * much it matters that someone is left out.
 */
export function settle<T, R>(order: T[], place: (order: T[]) => { value: R; missing: T[] }, weight: (item: T) => number = () => 1, rounds = 5): { value: R; missing: T[]; cost: number } {
  const run = (turn: T[]) => {
    const done = place(turn);
    return { ...done, cost: done.missing.reduce((sum, x) => sum + weight(x), 0) };
  };
  let last = run(order);
  let best = last;
  let next = order;
  for (let i = 1; i < rounds && last.missing.length > 0; i++) {
    const out = new Set(last.missing);
    // Those who matter most go first among them.
    next = [...[...last.missing].sort((a, b) => weight(b) - weight(a)), ...next.filter((x) => !out.has(x))];
    last = run(next);
    if (last.cost < best.cost) best = last;
  }
  return best;
}
