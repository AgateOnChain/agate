// Layers of grey stone with a brown vein: the ground of the banner and the profile picture.
// Arithmetic with a fixed seed, so it comes out the same on every machine.

import { mulberry32 } from "../src/lib/agate/shape.ts";

function hash(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, y, octaves) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum;
}

function layerHash(i) {
  let h = Math.imul(i | 0, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967295;
}

/** Colour by brightness. */
const GREY = [
  [0, [9, 9, 9]],
  [0.12, [56, 55, 54]],
  [0.24, [112, 110, 108]],
  [0.4, [185, 182, 179]],
];
const BROWN = [
  [0, [15, 11, 10]],
  [0.1, [50, 34, 27]],
  [0.2, [94, 62, 45]],
  [0.3, [143, 95, 67]],
  [0.42, [184, 130, 96]],
];
function shade(stops, lum) {
  let i = 0;
  while (i < stops.length - 2 && lum > stops[i + 1][0]) i++;
  const [a, low] = stops[i];
  const [b, high] = stops[i + 1];
  const t = Math.min(1, Math.max(0, (lum - a) / (b - a)));
  return low.map((v, c) => v + (high[c] - v) * t);
}

const SEED = 21;
const isVein = (i) => layerHash(i * 7 + 13 + SEED) > 0.86;

/**
 * A piece of the stone as raw RGB pixels.
 *
 * The layers are rings around a centre far below the picture, so they cross it as broad strata,
 * and a slow warp lets them wander. `view` is the piece of the stone that fills the picture, in
 * the stone's own units. `calm` darkens an ellipse where the emblem goes, in shares of the view.
 */
export function layeredStone(width, height, { view, calm, vignette }) {
  const k = width / view.width;
  const viewHeight = height / k;
  const rand = mulberry32(SEED * 7919 + 13);
  const out = Buffer.alloc(width * height * 3);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const u = px / width;
      const v = py / height;
      const x = view.x + u * view.width;
      const y = view.y + v * viewHeight;
      const wx = x + (fbm(x * 0.0026 + 11, y * 0.0026 + 3, 4) - 0.5) * 190;
      const wy = y + (fbm(x * 0.0026 + 47, y * 0.0026 + 29, 4) - 0.5) * 190;
      let t = Math.hypot((wx - 520) * 0.46, wy - 2300) / 30;
      t += 0.55 * Math.sin(t * 0.63) + 0.3 * Math.sin(t * 1.9 + 1.3); // layers of unequal width
      const i = Math.floor(t);
      const f = t - i;
      const vein = isVein(i);
      let lum = 0.075 + layerHash(i + SEED) * 0.17; // each layer its own tone
      if (vein) lum += 0.15;
      lum += 0.045 * Math.max(0, 1 - Math.min(f, 1 - f) / 0.045); // a fine pale seam between layers
      lum += 0.008 * Math.sin(t * 34 + fbm(x * 0.006, y * 0.006, 2) * 9); // lamination inside a layer
      lum *= 0.82 + 0.36 * fbm(x * 0.011 + 5, y * 0.011 + 9, 3); // mottling
      lum *= 1.12 - 0.3 * u - 0.1 * v; // light from the upper left
      const ex = 2 * u - 1;
      const ey = 2 * v - 1;
      lum *= 1 - vignette * Math.min(1, ex * ex * 0.75 + ey * ey * 0.5); // darker edges
      lum *= 1 - calm.amount * Math.max(0, 1 - Math.hypot((u - calm.x) / calm.rx, (v - calm.y) / calm.ry));
      // A vein is brown, and it stains the layers it touches.
      const brown = vein ? 1 : 0.35 * Math.max(isVein(i - 1) ? 1 - f : 0, isVein(i + 1) ? f : 0);
      const a = shade(GREY, lum);
      const b = shade(BROWN, lum);
      const grain = (rand() - 0.5) * 11;
      for (let c = 0; c < 3; c++) out[(py * width + px) * 3 + c] = Math.max(0, Math.min(255, Math.round(a[c] + (b[c] - a[c]) * brown + grain)));
    }
  }
  return out;
}
