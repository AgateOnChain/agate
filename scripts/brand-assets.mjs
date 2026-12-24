// Builds every brand file from two sources: the emblem's geometry (src/lib/agate/shape.ts)
// and the stored lettering (src/lib/agate/lettering.ts). Nothing is drawn by hand and nothing
// is downloaded, so the files can be rebuilt on any machine and come out the same.
//
//   npm run brand
//
// Vector files are written as text. Raster files are rendered from those vectors and from the
// banded stone texture below, which is arithmetic with a fixed seed.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { LINE_DESCRIPTOR, LINE_FLOWS, LINE_ROOTS, WORDMARK_CAPS } from "../src/lib/agate/lettering.ts";
import { emblemPaths, mulberry32 } from "../src/lib/agate/shape.ts";
import { BRAND_COLOURS } from "../src/lib/agate/palette.ts";
import { WORDMARK } from "../src/lib/agate/wordmark.ts";
import { cutStone } from "./cut-stone.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The dark inside of the stone and its palest layer, on light pages and in dark sections. */
const colour = (token) => BRAND_COLOURS.find((c) => c.token === token);
const INK = colour("--fg").paper;
const CREAM = colour("--fg").night;
const PAPER = colour("--bg").paper;
const NIGHT = colour("--bg").night;
/** --fg-3 of the dark sections: the second line of the headline. */
const QUIET = "#cd9c82";

const written = [];
function write(path, data) {
  const full = join(ROOT, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, data);
  written.push([path, Buffer.byteLength(data)]);
}

const n = (v) => Number(v.toFixed(2));

// ---------- vectors ----------

/** The emblem inside a square of `size`, as path elements. They take the fill of their group. */
const emblem = (size) =>
  emblemPaths(size)
    .map((p) => `<path d="${p.d}"/>`)
    .join("");

/** One stored line of lettering, set at `fontSize` with its baseline at (x, y). */
const letters = (l, fontSize, x, y) => `<path transform="translate(${n(x)} ${n(y)}) scale(${Number((fontSize / 1000).toFixed(5))})" d="${l.d}"/>`;

/** Where the ink of a line starts and ends, in thousandths of an em. Every point of an outline lies inside its glyph's box. */
function inkBounds(l) {
  const nums = l.d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  let x0 = Infinity;
  let x1 = -Infinity;
  for (let i = 0; i < nums.length; i += 2) {
    x0 = Math.min(x0, nums[i]);
    x1 = Math.max(x1, nums[i]);
  }
  return { x0, x1 };
}

function svg(width, height, body, { title, style = "" } = {}) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(width)} ${n(height)}" width="${n(width)}" height="${n(height)}"${title ? ' role="img"' : ""}>` +
    (title ? `<title>${title}</title>` : "") +
    (style ? `<style>${style}</style>` : "") +
    body +
    "</svg>\n"
  );
}

/**
 * The emblem next to the name, in the proportions the website uses: the name is set at 0.8 of
 * the emblem's height, 0.36 em away, with its capitals centred on the emblem.
 */
function lockup(fill) {
  const S = 100;
  const fontSize = S * 0.8;
  const x = S + fontSize * 0.36;
  const baseline = S / 2 + (WORDMARK.capHeight / 1000) * fontSize * 0.5;
  // The stone sits 5 units inside its square. The same margin closes the file on the right.
  const width = x + (inkBounds(WORDMARK).x1 / 1000) * fontSize + 5;
  return svg(width, S, `<g fill="${fill}"><g fill-rule="evenodd">${emblem(S)}</g>${letters(WORDMARK, fontSize, x, baseline)}</g>`, { title: "Agate" });
}

const emblemFile = (fill) => svg(100, 100, `<g fill="${fill}" fill-rule="evenodd">${emblem(100)}</g>`, { title: "Agate" });

/** A cream emblem on a square of dark stone. `share` is how much of the square the emblem's own square takes. */
function tile(size, share) {
  const s = size * share;
  const o = (size - s) / 2;
  return svg(size, size, `<rect width="${size}" height="${size}" fill="${NIGHT}"/><g transform="translate(${n(o)} ${n(o)})" fill="${CREAM}" fill-rule="evenodd">${emblem(s)}</g>`, {
    title: "Agate",
  });
}

/** The logo on a plain ground with room around it, for places that need a picture and not a vector. */
function plate(ground, fill) {
  const W = 1600;
  const H = 800;
  const S = 260;
  const fontSize = S * 0.8;
  const textX = S + fontSize * 0.36;
  const width = textX + (inkBounds(WORDMARK).x1 / 1000) * fontSize;
  const x = (W - width) / 2;
  const y = (H - S) / 2;
  const baseline = S / 2 + (WORDMARK.capHeight / 1000) * fontSize * 0.5;
  return svg(
    W,
    H,
    `<rect width="${W}" height="${H}" fill="${ground}"/><g transform="translate(${n(x)} ${n(y)})" fill="${fill}"><g fill-rule="evenodd">${emblem(S)}</g>${letters(WORDMARK, fontSize, textX, baseline)}</g>`,
    { title: "Agate" },
  );
}

// ---------- the stone texture ----------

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

function bandHash(i) {
  let h = Math.imul(i | 0, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967295;
}

/**
 * A cut slab of banded stone, as one brightness per pixel.
 *
 * Bands are rings around a centre far outside the picture, so they cross it as broad strata.
 * A slow warp lets them wander like growth lines. Each band has its own tone, a pale seam
 * and fine lamination. Light falls from the upper left, the edges darken, and a calm field
 * is kept dark where the type goes.
 */
function stone(width, height, o) {
  const k = width / o.design[0];
  const [dw, dh] = o.design;
  const rand = mulberry32(o.seed * 7919 + 13);
  const out = new Uint8Array(width * height);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const x = px / k;
      const y = py / k;
      const wx = x + (fbm(x * 0.0026 + 11, y * 0.0026 + 3, 4) - 0.5) * o.warp;
      const wy = y + (fbm(x * 0.0026 + 47, y * 0.0026 + 29, 4) - 0.5) * o.warp;
      let t = Math.hypot((wx - o.cx) * o.sx, (wy - o.cy) * o.sy) / o.band;
      t += 0.55 * Math.sin(t * 0.63) + 0.3 * Math.sin(t * 1.9 + 1.3); // bands of unequal width
      const i = Math.floor(t);
      const f = t - i;
      let lum = o.base + bandHash(i + o.seed) * o.range; // each band its own tone
      if (bandHash(i * 7 + 13 + o.seed) > 0.86) lum += o.bright; // the occasional pale band
      lum += o.seam * Math.max(0, 1 - Math.min(f, 1 - f) / 0.045); // a fine pale seam between bands
      lum += o.micro * Math.sin(t * 34 + fbm(x * 0.006, y * 0.006, 2) * 9); // lamination inside a band
      lum *= 0.82 + 0.36 * fbm(x * 0.011 + 5, y * 0.011 + 9, 3); // mottling
      lum *= 1.12 - 0.3 * (x / dw) - 0.1 * (y / dh); // light from the upper left
      const vx = (x - dw / 2) / (dw / 2);
      const vy = (y - dh / 2) / (dh / 2);
      lum *= 1 - 0.42 * Math.min(1, vx * vx * 0.75 + vy * vy * 0.5); // darker edges
      for (const c of o.calm) lum *= 1 - c.amount * Math.max(0, 1 - Math.hypot((x - c.x) / c.rx, (y - c.y) / c.ry));
      lum += (rand() - 0.5) * o.grain; // film grain
      out[py * width + px] = Math.max(0, Math.min(255, Math.round(lum * 255)));
    }
  }
  return out;
}

const STRATA = { cx: 520, cy: 2300, sx: 0.46, sy: 1, band: 30, warp: 190, base: 0.06, range: 0.17, bright: 0.12, seam: 0.045, micro: 0.008, grain: 0.085, seed: 21 };

// ---------- raster ----------

const png = (svgText, size) => sharp(Buffer.from(svgText), { density: 72 * 8 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** From the darkest layer of the stone over its reds, by brightness. */
const TONES = [
  [0.03, [31, 6, 4]],
  [0.13, [64, 17, 10]],
  [0.24, [116, 31, 17]],
  [0.42, [190, 72, 34]],
];
function toned(lum) {
  let i = 0;
  while (i < TONES.length - 2 && lum > TONES[i + 1][0]) i++;
  const [a, low] = TONES[i];
  const [b, high] = TONES[i + 1];
  const t = Math.min(1, Math.max(0, (lum - a) / (b - a)));
  return low.map((v, c) => Math.round(v + (high[c] - v) * t));
}

/** Layers of dark stone with marks over them, as a `sharp` picture that can be saved in any format. `cut` adds the stone of the home page. */
function onStone(width, height, texture, overlay, cut) {
  const lum = stone(width, height, texture);
  const rgb = Buffer.alloc(width * height * 3);
  const table = Array.from({ length: 256 }, (_, v) => toned(v / 255));
  for (let i = 0; i < lum.length; i++) rgb.set(table[lum[i]], i * 3);
  const layers = [{ input: Buffer.from(overlay), top: 0, left: 0 }];
  if (cut) layers.unshift({ input: cutStone(width, height, cut), raw: { width, height, channels: 4 }, top: 0, left: 0 });
  return sharp(rgb, { raw: { width, height, channels: 3 } }).composite(layers);
}

const asPng = (picture) => picture.png({ compressionLevel: 9 }).toBuffer();
// The grain makes a lossless file large. Where a link preview loads it, a JPEG a sixth of the size looks the same.
const asJpeg = (picture) => picture.jpeg({ quality: 86, mozjpeg: true }).toBuffer();

/** Cream type and emblem over the stone, with a soft shadow that keeps them apart from pale bands. */
function overlay(width, height, marks) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<style>.type .quiet{fill:${QUIET}}</style><defs><filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="9"/></filter></defs>` +
    `<g transform="translate(0 2)" fill="#000" opacity="0.5" filter="url(#soft)">${marks}</g>` +
    `<g class="type" fill="${CREAM}">${marks}</g>` +
    `</svg>`
  );
}

/** A Windows icon file that holds PNG pictures. */
function ico(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = 6 + 16 * entries.length;
  const directory = entries.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...directory, ...entries.map((e) => e.data)]);
}

// ---------- the files ----------

// Vector marks.
write("public/brand/agate-emblem-dark.svg", emblemFile(INK));
write("public/brand/agate-emblem-light.svg", emblemFile(CREAM));
write("public/brand/agate-logo-dark.svg", lockup(INK));
write("public/brand/agate-logo-light.svg", lockup(CREAM));

// The logo as pictures.
write("public/brand/agate-logo-on-paper.png", await sharp(Buffer.from(plate(PAPER, INK))).png({ compressionLevel: 9 }).toBuffer());
write("public/brand/agate-logo-on-stone.png", await sharp(Buffer.from(plate(NIGHT, CREAM))).png({ compressionLevel: 9 }).toBuffer());

// Profile picture. Platforms crop it to a circle, so the emblem keeps to the middle.
write("public/brand/agate-avatar.svg", tile(1024, 0.62));
write("public/brand/agate-avatar-1024.png", await png(tile(1024, 0.62), 1024));

// What the browser and the home screen show.
write(
  "src/app/icon.svg",
  svg(100, 100, `<g fill-rule="evenodd">${emblem(100)}</g>`, { style: `g{fill:${INK}}@media (prefers-color-scheme:dark){g{fill:${CREAM}}}` }),
);
write("src/app/apple-icon.png", await png(tile(180, 0.7), 180));
write("public/icons/icon-192.png", await png(tile(192, 0.7), 192));
write("public/icons/icon-512.png", await png(tile(512, 0.7), 512));
// A maskable icon may lose everything outside the middle 80 percent.
write("public/icons/icon-maskable-512.png", await png(tile(512, 0.56), 512));
write(
  "src/app/favicon.ico",
  ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await sharp(Buffer.from(tile(size * 8, 0.86))).resize(size, size).ensureAlpha().png().toBuffer() })))),
);

// Banner for X, 1500 x 500. The emblem and the name sit where the profile picture does not cover them.
{
  const W = 1500;
  const H = 500;
  const E = 132;
  const fontSize = 30;
  const top = (H - 26 - (E + 30 + fontSize * 1.21)) / 2;
  const nameWidth = (WORDMARK_CAPS.width / 1000) * fontSize;
  const marks =
    `<g transform="translate(${n(W / 2 - E / 2)} ${n(top)})" fill-rule="evenodd">${emblem(E)}</g>` + letters(WORDMARK_CAPS, fontSize, W / 2 - nameWidth / 2, top + E + 30 + fontSize * 0.97);
  const texture = { ...STRATA, design: [1500, 500], calm: [{ x: 750, y: 236, rx: 330, ry: 180, amount: 0.5 }] };
  write("public/brand/agate-x-banner-1500x500.png", await asPng(onStone(W, H, texture, overlay(W, H, marks))));
}

// The picture a link to the site unfolds into, 1200 x 630.
{
  const W = 1200;
  const H = 630;
  const left = 76;
  const E = 60;
  const nameSize = E * 0.8;
  const claim = 80;
  const marks =
    `<g transform="translate(${left - E * 0.05} 62)"><g fill-rule="evenodd">${emblem(E)}</g>${letters(WORDMARK, nameSize, E + nameSize * 0.36, E / 2 + (WORDMARK.capHeight / 1000) * nameSize * 0.5)}</g>` +
    letters(LINE_ROOTS, claim, left, 372) +
    // The second line is quieter, as on the home page.
    `<g class="quiet">${letters(LINE_FLOWS, claim, left, 372 + claim * 0.99)}</g>` +
    `<g class="quiet">${letters(LINE_DESCRIPTOR, 28, left, 556)}</g>`;
  const texture = {
    ...STRATA,
    design: [1500, 787.5],
    calm: [
      { x: 560, y: 500, rx: 760, ry: 330, amount: 0.62 },
      { x: 200, y: 110, rx: 330, ry: 150, amount: 0.4 },
    ],
  };
  const lay = overlay(W, H, marks);
  // The stone of the home page runs out of the picture on the right.
  const cut = { x: 1128, y: 300, reach: 285 };
  write("src/app/opengraph-image.jpg", await asJpeg(onStone(W, H, texture, lay, cut)));
  write("public/brand/agate-social-preview-1200x630.png", await asPng(onStone(W, H, texture, lay, cut)));
  // No line break at the end: the text goes into the page as it is.
  write("src/app/opengraph-image.alt.txt", "Agate. Follow the roots. See where value flows. On-chain intelligence for Solana.");
}

const pad = Math.max(...written.map(([p]) => p.length));
for (const [path, bytes] of written) console.log(path.padEnd(pad), String(Math.round(bytes / 102.4) / 10).padStart(8), "KB");
