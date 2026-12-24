// Builds every brand file from two sources: the emblem's geometry (src/lib/agate/shape.ts)
// and the stored lettering (src/lib/agate/lettering.ts). Nothing is drawn by hand and nothing
// is downloaded, so the files can be rebuilt on any machine and come out the same.
//
//   npm run brand
//
// Vector files are written as text. Raster files are rendered from those vectors and from the
// grounds: grey layers for the banner and the profile picture, the lit ground with the cut stone
// for the link preview. All of them are arithmetic with a fixed seed.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { LINE_DESCRIPTOR, LINE_FLOWS, LINE_ROOTS, WORDMARK_CAPS } from "../src/lib/agate/lettering.ts";
import { emblemPaths, mulberry32 } from "../src/lib/agate/shape.ts";
import { BRAND_COLOURS } from "../src/lib/agate/palette.ts";
import { WORDMARK } from "../src/lib/agate/wordmark.ts";
import { cutStone } from "./cut-stone.mjs";
import { layeredStone } from "./layered-stone.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The type and the ground, on a light tile and on the dark pages. */
const colour = (token) => BRAND_COLOURS.find((c) => c.token === token);
const INK = colour("--fg").paper;
const WHITE = colour("--fg").night;
const PAPER = colour("--bg").paper;
const NIGHT = colour("--bg").night;
/** The second line of a headline, between --fg-2 and --fg-3. */
const QUIET = "#c9b3a3";
/** What the emblem stands on in an icon: the colour of a filled control. */
const FIRED = "#c9421a";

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

/** The cream emblem on a square in the colour of the fired layer. `share` is how much of the square the emblem's own square takes. */
function tile(size, share) {
  const s = size * share;
  const o = (size - s) / 2;
  return svg(size, size, `<rect width="${size}" height="${size}" fill="${FIRED}"/><g transform="translate(${n(o)} ${n(o)})" fill="${WHITE}" fill-rule="evenodd">${emblem(s)}</g>`, {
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

// ---------- the ground of a picture ----------

/**
 * The dark ground of the site with the warm light of the home page on it. Each light is an ellipse
 * that fades to nothing. A little grain keeps the long gradients from showing steps.
 */
function litGround(width, height, lights) {
  const base = [1, 3, 5].map((i) => parseInt(NIGHT.slice(i, i + 2), 16));
  const rand = mulberry32(21 * 7919 + 13);
  const out = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = [...base];
      for (const l of lights) {
        const d = Math.min(1, Math.hypot((x - l.x) / l.rx, (y - l.y) / l.ry));
        const a = l.amount * (1 - d * d * (3 - 2 * d));
        for (let k = 0; k < 3; k++) c[k] += (l.colour[k] - c[k]) * a;
      }
      const g = (rand() - 0.5) * 3;
      for (let k = 0; k < 3; k++) out[(y * width + x) * 3 + k] = Math.max(0, Math.min(255, Math.round(c[k] + g)));
    }
  }
  return out;
}

const EMBER = [201, 66, 26];
const GLOW = [224, 96, 42];

// ---------- raster ----------

const png = (svgText, size) => sharp(Buffer.from(svgText), { density: 72 * 8 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

/** The lit ground with a cut stone and marks on it, as a `sharp` picture that can be saved in any format. */
function picture(width, height, { lights, cut, marks }) {
  return sharp(litGround(width, height, lights), { raw: { width, height, channels: 3 } }).composite([
    { input: cutStone(width, height, cut), raw: { width, height, channels: 4 }, top: 0, left: 0 },
    { input: Buffer.from(overlay(width, height, marks)), top: 0, left: 0 },
  ]);
}

/** The grey layers with cream marks on them and a soft shadow that keeps the two apart. */
function onLayers(width, height, stone, marks, blur) {
  const drawing =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<defs><filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${blur}"/></filter></defs>` +
    `<g transform="translate(0 2)" fill="#000" opacity="0.5" filter="url(#soft)">${marks}</g><g fill="${WHITE}">${marks}</g></svg>`;
  return sharp(layeredStone(width, height, stone), { raw: { width, height, channels: 3 } }).composite([{ input: Buffer.from(drawing), top: 0, left: 0 }]);
}

const asPng = (p) => p.png({ compressionLevel: 9 }).toBuffer();
// The grain makes a lossless file large. Where a link preview loads it, a JPEG a sixth of the size looks the same.
const asJpeg = (p) => p.jpeg({ quality: 86, mozjpeg: true }).toBuffer();

/** Cream type and emblem over the ground. What stands in a group "quiet" steps back. */
function overlay(width, height, marks) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    `<style>.type .quiet{fill:${QUIET}}</style><g class="type" fill="${WHITE}">${marks}</g>` +
    `</svg>`
  );
}

/** The emblem and the name as they stand at the head of a picture, with the emblem's top left corner at (x, y). */
function head(x, y, size) {
  const nameSize = size * 0.8;
  return `<g transform="translate(${n(x - size * 0.05)} ${n(y)})"><g fill-rule="evenodd">${emblem(size)}</g>${letters(WORDMARK, nameSize, size + nameSize * 0.36, size / 2 + (WORDMARK.capHeight / 1000) * nameSize * 0.5)}</g>`;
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
write("public/brand/agate-emblem-light.svg", emblemFile(WHITE));
write("public/brand/agate-logo-dark.svg", lockup(INK));
write("public/brand/agate-logo-light.svg", lockup(WHITE));

// The logo as pictures.
write("public/brand/agate-logo-on-paper.png", await sharp(Buffer.from(plate(PAPER, INK))).png({ compressionLevel: 9 }).toBuffer());
write("public/brand/agate-logo-on-stone.png", await sharp(Buffer.from(plate(NIGHT, WHITE))).png({ compressionLevel: 9 }).toBuffer());

// Profile picture: the emblem on a piece of the banner's stone. Platforms crop it to a circle, so
// the emblem keeps to the middle.
{
  const S = 1024;
  const E = S * 0.62;
  const marks = `<g transform="translate(${n((S - E) / 2)} ${n((S - E) / 2)})" fill-rule="evenodd">${emblem(E)}</g>`;
  const stone = { view: { x: 560, y: 20, width: 420 }, calm: { x: 0.5, y: 0.45, rx: 0.5, ry: 0.48, amount: 0.35 }, vignette: 0.2 };
  write("public/brand/agate-avatar-1024.png", await asPng(onLayers(S, S, stone, marks, 22)));
}

// What the browser and the home screen show.
write(
  "src/app/icon.svg",
  svg(100, 100, `<g fill-rule="evenodd">${emblem(100)}</g>`, { style: `g{fill:${INK}}@media (prefers-color-scheme:dark){g{fill:${WHITE}}}` }),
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

// Banner, 1500 x 500, for a profile and for a project page. A profile picture covers the lower left
// corner, so the emblem and the name stand in the middle, on the grey above the brown vein.
{
  const W = 1500;
  const H = 500;
  const E = 132;
  const size = 30;
  const top = (H - 26 - (E + 30 + size * 1.21)) / 2;
  const nameWidth = (WORDMARK_CAPS.width / 1000) * size;
  const marks =
    `<g transform="translate(${n(W / 2 - E / 2)} ${n(top)})" fill-rule="evenodd">${emblem(E)}</g>` + letters(WORDMARK_CAPS, size, W / 2 - nameWidth / 2, top + E + 30 + size * 0.97);
  const stone = { view: { x: 0, y: -58, width: W }, calm: { x: 0.5, y: 0.47, rx: 0.22, ry: 0.36, amount: 0.4 }, vignette: 0.32 };
  write("public/brand/agate-banner-1500x500.png", await asPng(onLayers(W, H, stone, marks, 9)));
}

// The picture a link to the site unfolds into, 1200 x 630.
{
  const W = 1200;
  const H = 630;
  const left = 76;
  const claim = 80;
  const marks =
    head(left, 62, 60) +
    letters(LINE_ROOTS, claim, left, 372) +
    // The second line is quieter.
    `<g class="quiet">${letters(LINE_FLOWS, claim, left, 372 + claim * 0.99)}</g>` +
    `<g class="quiet">${letters(LINE_DESCRIPTOR, 28, left, 556)}</g>`;
  const lights = [
    { x: 1080, y: 300, rx: 700, ry: 560, colour: EMBER, amount: 0.44 },
    { x: 1200, y: 0, rx: 420, ry: 360, colour: GLOW, amount: 0.2 },
    { x: 60, y: -40, rx: 520, ry: 330, colour: EMBER, amount: 0.16 },
  ];
  // The stone runs out of the picture on the right, as on the home page.
  const unfolded = () => picture(W, H, { lights, cut: { x: 1128, y: 300, reach: 285 }, marks });
  write("src/app/opengraph-image.jpg", await asJpeg(unfolded()));
  write("public/brand/agate-social-preview-1200x630.png", await asPng(unfolded()));
  // No line break at the end: the text goes into the page as it is.
  write("src/app/opengraph-image.alt.txt", "Agate. Follow the roots. See where value flows. On-chain intelligence for Solana.");
}

const pad = Math.max(...written.map(([p]) => p.length));
for (const [path, bytes] of written) console.log(path.padEnd(pad), String(Math.round(bytes / 102.4) / 10).padStart(8), "KB");
