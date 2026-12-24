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
  /** Between the address and the token, instead of on the far side. Only above or below. */
  near?: true;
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
}

/** From this lean to the left or right on, a label stands beside its address. */
const BESIDE_FROM = 0.4;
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
  return [...sizes.flatMap(far), ...(wish.crowded ? [] : sizes.map(near))];
}

export function labelSpot(ask: LabelAsk, choice: LabelChoice): LabelSpot {
  const half = HALF_HEIGHT[choice.lines];
  if (choice.side) {
    const right = ask.ux >= 0;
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
