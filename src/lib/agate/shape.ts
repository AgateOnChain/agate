/**
 * Geometry of an agate slice: nested, slightly irregular bands around an
 * off-centre core. The same generator draws the emblem, the favicon and the
 * banded nodes in the Roots graph, so every agate on the site is one family.
 *
 * Dependency-free on purpose: it is used by the browser, the server and the
 * brand asset script.
 */

/** Small deterministic generator, so a seed always draws the same stone. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hashes any string (an address) to a 32-bit seed. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface StoneShape {
  /** Harmonics of the outline: [frequency, amplitude, phase]. */
  harmonics: [number, number, number][];
  /** Direction in which inner bands drift, radians. */
  driftAngle: number;
  /** How far the core sits from the centre, as a share of the outer radius. */
  drift: number;
}

export const EMBLEM_SHAPE: StoneShape = {
  harmonics: [
    [2, 0.05, 0.6],
    [3, 0.034, 2.1],
    [5, 0.012, 4.4],
  ],
  driftAngle: -0.72,
  drift: 0.3,
};

/**
 * The emblem: an outer band, an inner band and the core. Each band is the
 * area between two outlines, so its thickness varies the way it does in a
 * cut stone. Values are positions between the rim (1) and the centre (0).
 */
export const EMBLEM_BANDS: { outer: number; inner: number; tone: "emerald" | "jade" | "soft" }[] = [
  { outer: 1, inner: 0.8, tone: "emerald" },
  { outer: 0.66, inner: 0.45, tone: "jade" },
  { outer: 0.26, inner: 0, tone: "soft" },
];

/** Path data for the emblem bands in a square viewBox. Use with fill-rule="evenodd". */
export function emblemPaths(size = 100, pad = 0.1): { d: string; tone: "emerald" | "jade" | "soft" }[] {
  return EMBLEM_BANDS.map((b) => ({
    tone: b.tone,
    d: bandPath(EMBLEM_SHAPE, b.outer, size, pad) + (b.inner > 0 ? bandPath(EMBLEM_SHAPE, b.inner, size, pad) : ""),
  }));
}

export function stoneShape(seed: number): StoneShape {
  const r = mulberry32(seed);
  return {
    harmonics: [
      [2, 0.03 + r() * 0.04, r() * Math.PI * 2],
      [3, 0.015 + r() * 0.03, r() * Math.PI * 2],
      [5, 0.004 + r() * 0.012, r() * Math.PI * 2],
    ],
    driftAngle: r() * Math.PI * 2,
    drift: 0.08 + r() * 0.14,
  };
}

/**
 * Radius of a band outline at angle `theta`.
 * `t` runs from 1 (outer rim) to 0 (centre). Inner bands follow the rim but
 * smooth out, the way they do in a real stone.
 */
export function bandRadius(shape: StoneShape, t: number, theta: number): number {
  let k = 1;
  for (const [f, a, p] of shape.harmonics) k += a * (0.35 + 0.65 * t) * Math.cos(f * theta + p);
  return t * k;
}

/** Centre of the band at `t`, in units of the outer radius. */
export function bandCentre(shape: StoneShape, t: number): [number, number] {
  const d = shape.drift * (1 - t);
  return [Math.cos(shape.driftAngle) * d, Math.sin(shape.driftAngle) * d];
}

/** Points of one band outline. */
export function bandPoints(shape: StoneShape, t: number, cx: number, cy: number, radius: number, samples = 56): [number, number][] {
  const [ox, oy] = bandCentre(shape, t);
  const pts: [number, number][] = [];
  for (let i = 0; i < samples; i++) {
    const th = (i / samples) * Math.PI * 2;
    const r = bandRadius(shape, t, th) * radius;
    pts.push([cx + ox * radius + Math.cos(th) * r, cy + oy * radius + Math.sin(th) * r]);
  }
  return pts;
}

/** Closed smooth SVG path through the points (Catmull-Rom converted to cubic segments). */
export function smoothPath(pts: [number, number][], digits = 2): string {
  const n = pts.length;
  const f = (v: number) => Number(v.toFixed(digits));
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += `C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + "Z";
}

/** SVG path for the band at `t` inside a square viewBox of `size`. */
export function bandPath(shape: StoneShape, t: number, size = 100, pad = 0.06, samples = 40): string {
  const radius = (size / 2) * (1 - pad);
  return smoothPath(bandPoints(shape, t, size / 2, size / 2, radius, samples));
}
