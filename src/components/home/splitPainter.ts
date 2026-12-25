import { crackOf, splitBands } from "@/lib/agate/split";
import { mulberry32, stoneShape } from "@/lib/agate/shape";
import { createGroundPainter, paintPlainGround } from "../agate/groundPainter";

/** Half the side of the picture, in the units of the stone: the stone and room for its shadow. */
const REACH = 338;

type Line = [number, number][];
type Side = -1 | 1;

function sheet(px: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = px;
  return [canvas, canvas.getContext("2d")!];
}

function paintStone(seed: number, shut: boolean, px: number): HTMLCanvasElement {
  const shape = stoneShape(seed);
  const { radii, bands } = splitBands(seed, shut);
  const size = REACH * 2;
  const dpr = px / size;
  const [out, x] = sheet(px);
  const ground = document.createElement("canvas");
  const painter = createGroundPainter(ground);
  if (painter?.paint({ w: size, h: size, dpr, cam: { x: REACH, y: REACH, z: 1 }, shape, radii, bands, unit: 1, seed, time: null })) {
    x.drawImage(ground, 0, 0, px, px);
  } else {
    // Without a graphics card the stone is drawn as plain bands.
    x.setTransform(dpr, 0, 0, dpr, px / 2, px / 2);
    paintPlainGround(x, shape, radii, bands);
  }
  painter?.dispose();
  return out;
}

const follow = (x: CanvasRenderingContext2D, line: Line, k: number) => line.forEach(([a, b], i) => (i ? x.lineTo(a * k, b * k) : x.moveTo(a * k, b * k)));

/** Cuts what is drawn to the outline of the stone. Drawn several times over, because its rim is half transparent. */
function within(x: CanvasRenderingContext2D, stone: HTMLCanvasElement) {
  x.globalAlpha = 1;
  x.globalCompositeOperation = "destination-in";
  for (let i = 0; i < 6; i++) x.drawImage(stone, 0, 0);
}

function onSide(canvas: HTMLCanvasElement, line: Line, side: Side, px: number, draw: (x: CanvasRenderingContext2D) => void) {
  canvas.width = canvas.height = px;
  const x = canvas.getContext("2d")!;
  const far = side < 0 ? -9 : px + 9;
  x.beginPath();
  follow(x, line, px / 1000);
  x.lineTo(far, px + 9);
  x.lineTo(far, -9);
  x.closePath();
  x.clip();
  draw(x);
}

/** The broken edge: a strip of pale crystal that catches the light. */
function brokenEdge(line: Line, side: Side, stone: HTMLCanvasElement, px: number): HTMLCanvasElement {
  const [out, x] = sheet(px);
  const k = px / 1000;
  const r = mulberry32(line.length * 31 + 7);
  x.lineJoin = "round";
  for (const [width, colour] of [[46, "rgba(20,14,10,.5)"], [25, "#7d5a43"], [19, "#e9d9c8"], [7, "#fffaf3"]] as const) {
    x.beginPath();
    follow(x, line, k);
    x.lineWidth = width * k;
    x.strokeStyle = colour;
    x.stroke();
  }
  x.globalAlpha = 0.75;
  for (const [a, b] of line) {
    for (let i = 0; i < 5; i++) {
      const cx = (a + side * r() * 9.5) * k;
      const s = (2 + r() * 7) * k;
      x.fillStyle = ["#fff", "#cdb8a4", "#f7ead9", "#a58870"][Math.floor(r() * 4)];
      const cy = (b + r() * 30) * k;
      x.beginPath();
      x.moveTo(cx, cy - s);
      x.lineTo(cx + s * 0.7, cy + s * 0.3);
      x.lineTo(cx - s * 0.5, cy + s * 0.7);
      x.fill();
    }
  }
  within(x, stone);
  return out;
}

/** The sealed bytes, cut into the shut half. */
function engraved(stone: HTMLCanvasElement, bytes: Uint8Array | null, px: number): HTMLCanvasElement {
  if (!bytes) return stone;
  const [out, x] = sheet(px);
  const k = px / 1000;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  x.fillStyle = "rgba(19,15,12,.34)";
  x.fillRect(0, 0, px, px);
  x.font = `500 ${25 * k}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  for (let row = 0; row < 27; row++) {
    const text = hex.slice(row * 11, row * 11 + 11).join(" ");
    const y = (66 + row * 34) * k;
    x.fillStyle = "rgba(0,0,0,.55)";
    x.fillText(text, 60 * k, y - 1.6 * k);
    x.fillStyle = "rgba(255,226,198,.62)";
    x.fillText(text, 60 * k, y);
  }
  within(x, stone);
  x.globalCompositeOperation = "destination-over";
  x.drawImage(stone, 0, 0);
  return out;
}

export interface SplitCanvases {
  /** Each half as it looks while the stone is whole. */
  left: HTMLCanvasElement;
  right: HTMLCanvasElement;
  /** What comes into view as they part: the shut half with its bytes, and the edge of the open one. */
  shut: HTMLCanvasElement;
  edge: HTMLCanvasElement;
}

/** Draws both halves. Returns the crack, for the line of light that runs down it and the chips that fall. */
export function paintSplit(to: SplitCanvases, seed: number, bytes: Uint8Array | null, px: number): Line {
  const line = crackOf(seed);
  const open = paintStone(seed, false, px);
  const closed = paintStone(seed, true, px);
  onSide(to.left, line, -1, px, (x) => x.drawImage(open, 0, 0));
  onSide(to.right, line, 1, px, (x) => x.drawImage(open, 0, 0));
  onSide(to.shut, line, -1, px, (x) => {
    x.drawImage(engraved(closed, bytes, px), 0, 0);
    x.drawImage(brokenEdge(line, -1, closed, px), 0, 0);
  });
  onSide(to.edge, line, 1, px, (x) => x.drawImage(brokenEdge(line, 1, closed, px), 0, 0));
  return line;
}

/** Chips of quartz that fly off as the stone breaks, on a canvas 1.4 times as wide as the stone. Returns a way to stop them. */
export function flyChips(canvas: HTMLCanvasElement, line: Line): () => void {
  const size = (canvas.width = canvas.height = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2)));
  const x = canvas.getContext("2d")!;
  const at = (v: number) => size * (1 / 7 + ((v / 1000) * 5) / 7);
  const chips = [...line, ...line]
    .map(([a, b]) => ({
      x: at(a),
      y: at(b),
      vx: (Math.random() - 0.5) * size * 0.62,
      vy: -Math.random() * size * 0.24,
      r: (0.002 + Math.random() * 0.005) * size,
      turn: Math.random() * 6,
      colour: ["#fffaf3", "#e9d9c8", "#c08e6a", "#f2ab6b"][Math.floor(Math.random() * 4)],
    }))
    .filter((c) => c.y > size * 0.18 && c.y < size * 0.82);
  const start = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    const t = Math.max(0, now - start) / 1000;
    x.clearRect(0, 0, size, size);
    if (t > 1.15) return;
    x.globalAlpha = 1 - t / 1.15;
    for (const c of chips) {
      x.save();
      x.translate(c.x + c.vx * t, c.y + c.vy * t + size * 0.55 * t * t);
      x.rotate(c.turn + t * 7);
      x.fillStyle = c.colour;
      x.beginPath();
      x.moveTo(0, -c.r);
      x.lineTo(c.r * 0.8, c.r * 0.5);
      x.lineTo(-c.r * 0.6, c.r * 0.7);
      x.fill();
      x.restore();
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
