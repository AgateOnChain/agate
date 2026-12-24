// The painted stone of the site as a picture: the same arithmetic as the shader in
// src/components/agate/groundPainter.ts, one pixel after the other. Without the passing light.

import { groundRadii, rampOf, stoneBands } from "../src/lib/agate/ground.ts";
import { STONE_COLOURS } from "../src/lib/agate/palette.ts";
import { EMBLEM_SHAPE, seedOf } from "../src/lib/agate/shape.ts";

const fract = (v) => v - Math.floor(v);
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v) => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function hash(x, y) {
  let a = fract(x * 0.1031);
  let b = fract(y * 0.1031);
  let c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d;
  b += d;
  c += d;
  return fract((a + b) * c);
}
function vnoise(x, y) {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = (x - i) * (x - i) * (3 - 2 * (x - i));
  const v = (y - j) * (y - j) * (3 - 2 * (y - j));
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
const fbm = (x, y) => 0.55 * vnoise(x, y) + 0.29 * vnoise(x * 2.07 + 5.3, y * 2.07 + 5.3) + 0.16 * vnoise(x * 4.31 + 11.9, y * 4.31 + 11.9);

const DARK = channels(STONE_COLOURS.crystal[0]);
const LIGHT = channels(STONE_COLOURS.crystal[1]);

function crystal(qx, qy, seed) {
  const gx = qx / 15;
  const gy = qy / 15;
  let near = 9;
  let next = 9;
  let id = [0, 0];
  let away = [0, 0];
  for (let y = -1; y <= 1; y++) {
    for (let x = -1; x <= 1; x++) {
      const ox = Math.floor(gx) + x;
      const oy = Math.floor(gy) + y;
      const dx = ox + 0.12 + 0.76 * hash(ox + seed + 3.7, oy + seed + 3.7) - gx;
      const dy = oy + 0.12 + 0.76 * hash((ox + seed) * 1.3 + 41.1, (oy + seed) * 1.3 + 41.1) - gy;
      const l = dx * dx + dy * dy;
      if (l < near) {
        next = near;
        near = l;
        id = [ox, oy];
        away = [dx, dy];
      } else if (l < next) next = l;
    }
  }
  const h = hash(id[0] + seed * 1.7, id[1] + seed * 1.7);
  const sx = hash(id[0] + 12.7, id[1] + 12.7) - 0.499;
  const sy = hash((id[0] + 9) * 1.3 + 41.1, (id[1] + 9) * 1.3 + 41.1) - 0.499;
  const slope = (away[0] * sx + away[1] * sy) / Math.hypot(sx, sy);
  const seam = 1 - smoothstep(0.02, 0.11, Math.sqrt(next) - Math.sqrt(near));
  const v = clamp(0.12 + 0.62 * h * h + 0.42 * slope + 0.05 * Math.sin(h * 40) + 0.3 * seam);
  return DARK.map((c, i) => mix(c, LIGHT[i], v));
}

/**
 * The stone of the home page as raw pixels with an alpha channel.
 * `x`, `y` is where its middle lies and `reach` how far its rim is from there, in pixels.
 */
export function cutStone(width, height, { x: cx, y: cy, reach }) {
  const radii = groundRadii({ core: 46, calm: 96, edge: [196, 204] });
  const seed32 = seedOf("Agate");
  const ramp = rampOf(stoneBands(radii, seed32), radii.rim, 2048);
  const seed = (seed32 % 997) / 7;
  const { core, calm, rind: rindAt, rim } = radii;
  const texel = rim / reach;
  const band = (r) => Math.min(2047, Math.max(0, Math.floor((r / rim) * 2048))) * 4;
  const out = Buffer.alloc(width * height * 4);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const x = (px + 0.5 - cx) * texel;
      const y = (py + 0.5 - cy) * texel;
      const len = Math.hypot(x, y);
      const th = Math.atan2(y, x);
      let k = 1;
      for (const [f, a, p] of EMBLEM_SHAPE.harmonics) k += a * Math.cos(f * th + p);
      const at = len / k;
      if (at > rim + 46) continue;
      const dx = x / Math.max(len, 0.001);
      const dy = y / Math.max(len, 0.001);
      const slow = fbm(x * 0.019 + seed, y * 0.019 + seed);
      const mid = fbm(x * 0.075 + seed * 2, y * 0.075 + seed * 2);
      const fine = vnoise(x * 0.42 + seed, y * 0.42 + seed);
      const bright = smoothstep(calm - 6, calm + 10, at);
      const r = at + (mid - 0.5) * mix(2.6, 5.2, bright) + (fine - 0.5) * mix(0.7, 1.9, bright);
      const s = Math.max(texel * 0.75, 0.22);
      const lines = Math.sin((at + mid * 9) * 2.6) * smoothstep(0.95, 0.35, texel);
      const rind = smoothstep(rindAt - texel, rindAt + texel, r);
      const rough = 0.62 + 0.95 * fbm(x * 0.42 + 3, y * 0.42 + 3);
      const heart = 1 - smoothstep(core - texel, core + texel, at);
      const gem = heart > 0 ? crystal(x, y, seed) : DARK;
      const halo = 0.85 * smoothstep(1.7, 0.5, Math.abs(at - core - 0.6));
      const light = 1 + 0.12 * (dx * -0.5 + dy * -0.86) * smoothstep(core, rim, at);
      const edge = at + (fbm(x * 0.11 + 7, y * 0.11 + 7) - 0.5) * 6 + (vnoise(x * 0.6, y * 0.6) - 0.5) * 1.8;
      const inside = 1 - smoothstep(rim - 3.6 - texel, rim - 3.6 + texel, edge);
      const below = Math.max(0, at - rim + 5 - 9 * dy);
      const shade = 0.34 * Math.exp(-below / 13) * smoothstep(46, 20, at - rim);
      const o = (py * width + px) * 4;
      for (let i = 0; i < 3; i++) {
        let c = 0;
        for (const step of [-1.5, -0.5, 0.5, 1.5]) c += ramp[band(r + step * s) + i] / 1020;
        c *= 1 + 0.045 * lines + 0.24 * (slow - 0.5);
        c = mix(c, c * rough, rind);
        c = mix(c, gem[i], heart);
        c = mix(c, [0.93, 0.88, 0.83][i], halo);
        c = clamp(c * light + (hash(px, py) - 0.5) * 0.028);
        out[o + i] = Math.round(255 * c);
      }
      // Stone where it is solid, a warm shadow beside it.
      const a = inside + (1 - inside) * shade;
      if (a > 0) for (let i = 0; i < 3; i++) out[o + i] = Math.round((out[o + i] * inside + [28, 23, 20][i] * (1 - inside) * shade) / a);
      out[o + 3] = Math.round(255 * a);
    }
  }
  return out;
}
