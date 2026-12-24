import { STONE_COLOURS as C } from "./palette.ts";
import { bandRadius, mulberry32, type StoneShape } from "./shape.ts";

/**
 * The cut stone a network is drawn on.
 *
 * Seen from the core outwards it is dark and calm where the lines run, then lights up through
 * brown and sand to a pale grey, turns dark once more for the band the outermost addresses stand on,
 * and ends in a rough rind. Every radius is given before the outline of the stone bends it,
 * the way the layouts give theirs.
 *
 * The bands are worked out here and drawn elsewhere: by a shader where the browser has one,
 * as filled outlines where it has not.
 */

export interface GroundRadii {
  /** The crystal in the middle. */
  core: number;
  /** Up to here the stone is dark. */
  calm: number;
  /** The dark band under the outermost addresses. Null while there are none. */
  track: [number, number] | null;
  /** Where the rind begins, and where the stone ends. */
  rind: number;
  rim: number;
}

export interface Band {
  from: number;
  to: number;
  colour: string;
}

/** Where the addresses of a map stand, as radii before the outline bends them. */
export interface GroundAsk {
  core: number;
  /** The farthest row that is not at the edge. 0 when there is none. */
  calm: number;
  /** The nearest and the farthest row at the edge. Null while the token stands alone. */
  edge: [number, number] | null;
}

/** The radii of a stone that has room for its addresses. Everything scales with the core, which is smaller on a phone. */
export function groundRadii(o: GroundAsk): GroundRadii {
  const unit = o.core / 46;
  if (!o.edge) {
    const rim = o.core + 44 * unit;
    return { core: o.core, calm: o.core + 8 * unit, track: null, rind: rim - 7 * unit, rim };
  }
  const inner = Math.max(o.core + 24 * unit, o.edge[0] - 13 * unit);
  const track: [number, number] = [inner, Math.max(inner + 22 * unit, o.edge[1] + 12 * unit)];
  const rim = track[1] + 30 * unit;
  // Most of a line runs over the dark inside, where its colour reads. The bright bands keep some room in any case.
  const calm = Math.min(track[0] - Math.min(34 * unit, (track[0] - o.core) * 0.6), Math.max(o.core + 8 * unit, o.calm + 15 * unit, track[0] - 84 * unit));
  return { core: o.core, calm, track, rind: rim - 10 * unit, rim };
}

/** What a map asks of its stone: the outermost ring that is taken stands on the dark band at the edge. */
export function groundAsk(core: number, placed: Iterable<{ ring: "core" | "hub" | "holder" | "active"; radius: number }>): GroundAsk {
  const rows: Record<"hub" | "holder" | "active", [number, number] | null> = { hub: null, holder: null, active: null };
  for (const p of placed) {
    if (p.ring === "core") continue;
    const r = rows[p.ring];
    rows[p.ring] = r ? [Math.min(r[0], p.radius), Math.max(r[1], p.radius)] : [p.radius, p.radius];
  }
  const taken = [rows.hub, rows.holder, rows.active].filter((r) => r !== null);
  const edge = taken.pop() ?? null;
  return { core, calm: Math.max(0, ...taken.map((r) => r[1])), edge };
}

/** How far the stone of a map reaches from the token, with a little room around its rough edge. */
export function stoneReach(shape: StoneShape, core: number, placed: Parameters<typeof groundAsk>[1]): number {
  return groundReach(shape, groundRadii(groundAsk(core, placed)).rim) + 4;
}

/** A stone on its way from one size to another. */
export function betweenRadii(a: GroundRadii, b: GroundRadii, t: number): GroundRadii {
  const mix = (x: number, y: number) => x + (y - x) * t;
  // A stone without a band at its edge grows one out of its rim.
  const from = a.track ?? [a.rind - 0.02, a.rind - 0.01];
  return {
    core: mix(a.core, b.core),
    calm: mix(a.calm, b.calm),
    track: b.track ? [mix(from[0], b.track[0]), mix(from[1], b.track[1])] : null,
    rind: mix(a.rind, b.rind),
    rim: mix(a.rim, b.rim),
  };
}

/** Cuts a stretch into bands of the given colours, each as wide as its share. */
function cut(from: number, to: number, parts: { colour: string; width: number }[], into: Band[]) {
  const total = parts.reduce((n, p) => n + p.width, 0);
  let at = from;
  parts.forEach((p, i) => {
    const end = i === parts.length - 1 ? to : at + ((to - from) * p.width) / total;
    into.push({ from: at, to: end, colour: p.colour });
    at = end;
  });
}

/**
 * The bands of a stone from its core to its rim. The seed decides the order and the widths of the thin
 * ones, so every address has a stone of its own. How many there are does not depend on the radii:
 * while a stone grows its bands widen, and none jumps to another place.
 */
export function stoneBands(g: GroundRadii, seed: number): Band[] {
  const r = mulberry32((seed ^ 0x5bd1e995) >>> 0);
  const pick = (list: readonly string[]) => list[Math.floor(r() * list.length)];
  const bands: Band[] = [];

  // The dark inside: many thin layers of nearly one colour.
  const inside: { colour: string; width: number }[] = [];
  let before = "";
  for (let i = 0; i < 26; i++) {
    let colour = pick(C.dark);
    if (colour === before) colour = C.dark[(C.dark.indexOf(colour as (typeof C.dark)[number]) + 1) % C.dark.length];
    before = colour;
    inside.push({ colour, width: 0.5 + r() * 1.6 });
  }
  cut(g.core, g.calm, inside, bands);

  // It lights up in steps, each split into two thin layers that swap places at random, with one wide pale band at the end.
  const glow: { colour: string; width: number }[] = [];
  C.glow.forEach((colour, i) => {
    const next = C.glow[Math.min(i + 1, C.glow.length - 1)];
    const w = 0.7 + r() * 0.9;
    if (r() < 0.45) glow.push({ colour, width: w * 0.55 }, { colour: next, width: 0.18 + r() * 0.16 }, { colour, width: w * 0.45 });
    else glow.push({ colour, width: w });
  });
  glow.push({ colour: C.pale[0], width: 1.5 + r() * 1.3 }, { colour: C.pale[1], width: 0.5 + r() * 0.6 }, { colour: C.glow[4], width: 0.5 + r() * 0.5 }, { colour: C.glow[1], width: 0.5 + r() * 0.4 });

  if (g.track) {
    cut(g.calm, g.track[0], glow, bands);
    cut(g.track[0], g.track[1], [0, 1, 2, 3, 4].map(() => ({ colour: pick(C.track), width: 0.8 + r() })), bands);
    cut(
      g.track[1],
      g.rind,
      [
        { colour: C.glow[2], width: 0.7 + r() * 0.5 },
        { colour: C.pale[0], width: 0.7 + r() * 0.7 },
        { colour: C.glow[3], width: 0.6 + r() * 0.5 },
        { colour: C.dark[1], width: 0.4 + r() * 0.4 },
        { colour: C.glow[5], width: 0.5 + r() * 0.5 },
      ],
      bands,
    );
  } else cut(g.calm, g.rind, glow, bands);
  cut(g.rind, g.rim, [{ colour: C.rind[0], width: 1 }, { colour: C.rind[1], width: 1 }], bands);
  return bands;
}

/** The colour of the stone at a radius. */
export function bandColourAt(bands: Band[], radius: number): string {
  for (const b of bands) if (radius < b.to) return b.colour;
  return bands[bands.length - 1].colour;
}

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** The bands as one row of pixels from the middle of the stone to its rim, for a shader to look up. */
export function rampOf(bands: Band[], rim: number, width = 1024): Uint8Array {
  const out = new Uint8Array(width * 4);
  let b = 0;
  for (let i = 0; i < width; i++) {
    const at = ((i + 0.5) / width) * rim;
    while (b < bands.length - 1 && at >= bands[b].to) b++;
    const [r, g, bl] = rgb(bands[b].colour);
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = bl;
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** The radius of the band a point lies on: its distance from the core with the outline undone. */
export function stonePlace(shape: StoneShape, x: number, y: number): number {
  const r = Math.hypot(x, y);
  return r < 1e-9 ? 0 : r / bandRadius(shape, 1, Math.atan2(y, x));
}

/** How far a stone reaches from its middle at its widest. */
export function groundReach(shape: StoneShape, rim: number): number {
  let most = 0;
  for (let i = 0; i < 120; i++) most = Math.max(most, bandRadius(shape, 1, (i / 60) * Math.PI));
  return most * rim;
}
