import { bandRadius, stoneShape } from "@/lib/agate/shape";
import { LAYERS } from "@/lib/play/score";

/*
 * The stone of the game: a rough outside that falls away from the rim inwards, and the cut layers under it.
 * Both are pictures made once and shipped with the site. What moves is drawn over them.
 */

const TAU = Math.PI * 2;
/** The stone in its own units: the pictures are 1000 wide and the rim lies about 440 from the middle. */
const SIZE = 1000;
const RIM = 440;
/** The part of the radius that the lit core keeps when every layer is gone. */
const CORE = 0.17;
const SHAPE = stoneShape(5150);

const INK = "#1f1814";
const LIGHT = "#fff6ec";
const GLOW = "#ffc48c";
const CHIPS = ["#8a7a6e", "#5b4f47", "#a8978a", "#463c36"];
const SPARKS = ["#cfae92", "#f4eee7", "#a96c49", "#704630"];

export type Point = [number, number];
type Ctx = CanvasRenderingContext2D;

interface Crack {
  points: Point[];
  age: number;
}
interface Word {
  x: number;
  y: number;
  text: string;
  good: boolean;
  age: number;
}
interface Chip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  turn: number;
  spin: number;
  colour: string;
  age: number;
}

const hash = (x: number, y: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number) => t * t * (3 - 2 * t);
function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smooth(x - i);
  const v = smooth(y - j);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
  const low = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return top + (low - top) * v;
}

/** How far the broken edge stands off the smooth outline, once for each of its points. */
const EDGE = Array.from({ length: 220 }, (_, i) => {
  const a = (i / 220) * TAU;
  return { a, jag: (hash(i, 5) - 0.5) * 11 + (noise(Math.cos(a) * 5 + 9, Math.sin(a) * 5 + 9) - 0.5) * 26 };
});

function picture(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  return img.decode().then(() => img);
}

/** Where the stone lies in a frame of a given size. `size` is the room for it, side to side. */
export type Lie = (w: number, h: number) => { x: number; y: number; size: number };

export class Rock {
  /** How many layers are open. The drawing follows. */
  layer = 0;
  private shown = 0;
  /** Where the hammer is, in the stone's units. Null hides it. */
  hammer: Point | null = null;
  /** What a running song draws on the stone. Answers whether it is still moving. */
  overlay: ((g: Ctx, textScale: number) => boolean) | null = null;
  /** Grows and shrinks the stone a little on the beat. */
  pulse = 0;

  private g: Ctx;
  private font: string;
  private inside: HTMLImageElement | null = null;
  private rough: HTMLImageElement | null = null;
  private cracks: Crack[] = [];
  private words: Word[] = [];
  private chips: Chip[] = [];
  private shake = 0;
  private swing = 0;
  private core = 0;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private x = 0;
  private y = 0;
  private scale = 1;
  private raf = 0;
  private before = 0;
  private gone = false;
  private place: Lie = (w, h) => ({ x: w / 2, y: h / 2, size: Math.min(w, h) });

  constructor(
    private canvas: HTMLCanvasElement,
    readonly calm: boolean,
    ready: (ok: boolean) => void,
  ) {
    this.g = canvas.getContext("2d")!;
    this.font = getComputedStyle(canvas).fontFamily;
    Promise.all([picture("/play/inside.webp"), picture("/play/rough.webp")]).then(
      ([inside, rough]) => {
        if (this.gone) return;
        this.inside = inside;
        this.rough = rough;
        this.wake();
        ready(true);
      },
      () => !this.gone && ready(false),
    );
  }

  lie(place: Lie) {
    this.place = place;
    this.fit();
  }

  fit() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = width;
    this.h = height;
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    const { x, y, size } = this.place(width, height);
    this.x = x;
    this.y = y;
    this.scale = Math.max(0.1, size / 960);
    this.wake();
  }

  /** A point of the page in the stone's units. */
  at(clientX: number, clientY: number): Point {
    const box = this.canvas.getBoundingClientRect();
    return [(clientX - box.left - this.x) / this.scale, (clientY - box.top - this.y) / this.scale];
  }

  reset() {
    this.layer = this.shown = this.core = 0;
    this.cracks = [];
    this.words = [];
    this.chips = [];
    this.wake();
  }

  hit(shake: number) {
    this.swing = 1;
    if (!this.calm) this.shake = shake;
    this.wake();
  }

  /** Cracks that run out from the point that was hit. */
  star(x: number, y: number) {
    const arms = 4 + Math.floor(Math.random() * 3);
    const turn = Math.random() * TAU;
    for (let k = 0; k < arms; k++) {
      let a = turn + (k / arms) * TAU + (Math.random() - 0.5) * 0.7;
      let [px, py] = [x, y];
      const points: Point[] = [[x, y]];
      for (let i = 4 + Math.floor(Math.random() * 7); i > 0; i--) {
        a += (Math.random() - 0.5) * 0.8;
        const d = 9 + Math.random() * 13;
        px += Math.cos(a) * d;
        py += Math.sin(a) * d;
        points.push([px, py]);
      }
      this.cracks.push({ points, age: 0 });
    }
  }

  /** A crack from one mark to the next. */
  crack(from: Point, to: Point) {
    const points = Array.from({ length: 6 }, (_, i): Point => {
      const off = i % 5 ? (Math.random() - 0.5) * 16 : 0;
      return [from[0] + ((to[0] - from[0]) * i) / 5 + off, from[1] + ((to[1] - from[1]) * i) / 5 - off];
    });
    this.cracks.push({ points, age: 0 });
  }

  burst(x: number, y: number, count: number, warm: boolean) {
    if (this.calm) return;
    const colours = warm ? SPARKS : CHIPS;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = 90 + Math.random() * 430;
      this.chips.push({
        x: x + (Math.random() - 0.5) * 40,
        y: y + (Math.random() - 0.5) * 40,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 330,
        size: 3 + Math.random() * 11,
        turn: Math.random() * TAU,
        spin: (Math.random() - 0.5) * 18,
        colour: colours[i % colours.length],
        age: 0,
      });
    }
  }

  /** One word at a time, so a fast run does not write over itself. */
  say(x: number, y: number, text: string, good: boolean) {
    this.words = [{ x, y, text, good, age: 0.35 }];
    this.wake();
  }

  wake() {
    if (this.raf || !this.rough || this.gone) return;
    this.before = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  end() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
  }

  private frame = (now: number) => {
    this.raf = 0;
    const dt = Math.min(0.05, Math.max(0, (now - this.before) / 1000));
    this.before = now;
    if (this.draw(now, dt) && !this.gone && !this.raf) this.raf = requestAnimationFrame(this.frame);
  };

  private draw(now: number, dt: number): boolean {
    const { g, dpr, scale } = this;
    let busy = false;

    const gap = this.layer - this.shown;
    if (Math.abs(gap) > 0.005) {
      this.shown += gap * Math.min(1, dt * (this.calm ? 60 : 7));
      busy = true;
    } else this.shown = this.layer;
    this.shake = this.shake > 0.004 ? this.shake * Math.exp(-dt * 8) : 0;
    this.swing = this.swing > 0.004 ? this.swing * Math.exp(-dt * 11) : 0;
    if (this.shake || this.swing) busy = true;
    const lit = this.layer >= LAYERS ? 1 : 0;
    this.core += (lit - this.core) * Math.min(1, dt * 3);
    if (Math.abs(lit - this.core) < 0.004) this.core = lit;
    else busy = true;
    if (this.core && !this.calm) busy = true;

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    const jolt = () => (Math.random() - 0.5) * this.shake * 22 * scale;
    g.translate(this.x + jolt(), this.y + jolt());
    g.scale(scale * (1 + this.pulse), scale * (1 + this.pulse));

    const open = this.shown > 0.05;
    const t = 1 - Math.min(1, this.shown / LAYERS) * (1 - CORE);
    this.drawShadow();
    if (open) g.drawImage(this.inside!, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
    if (t > CORE + 0.004) this.drawShell(open ? this.edge(t) : null);

    g.save();
    if (open) g.clip(this.edge(Math.max(CORE, t)));
    for (const c of this.cracks) if (this.drawCrack(c, dt)) busy = true;
    g.restore();
    this.cracks = this.cracks.filter((c) => c.age < 5).slice(-60);

    if (this.core) this.drawGlow(now);
    if (this.overlay?.(g, 1 / Math.max(0.45, scale))) busy = true;
    if (this.drawWords(dt, 1 / Math.max(0.45, scale))) busy = true;
    if (this.drawChips(dt)) busy = true;
    if (this.hammer) this.drawHammer(...this.hammer);
    return busy;
  }

  /** The jagged edge up to which the rough stone has fallen away. `t` is 1 at the rim and 0 in the middle. */
  private edge(t: number): Path2D {
    const p = new Path2D();
    EDGE.forEach(({ a, jag }, i) => {
      const r = Math.max(4, bandRadius(SHAPE, t, a) * RIM + (t < 1 ? jag : 0));
      if (i) p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else p.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    });
    p.closePath();
    return p;
  }

  private drawShadow() {
    const { g } = this;
    g.save();
    g.translate(26, 44);
    g.filter = `blur(${Math.round(24 * this.scale * this.dpr)}px)`;
    g.fillStyle = "rgba(60, 34, 18, 0.42)";
    g.fill(this.edge(1));
    g.restore();
  }

  private drawShell(edge: Path2D | null) {
    const { g } = this;
    const k = this.scale * this.dpr;
    if (edge) {
      g.save();
      g.shadowColor = "rgba(20, 10, 4, 0.8)";
      g.shadowBlur = 30 * k;
      g.shadowOffsetX = 6 * k;
      g.shadowOffsetY = 12 * k;
      g.fillStyle = "#2b211b";
      g.fill(edge);
      g.restore();
    }
    g.save();
    if (edge) g.clip(edge);
    g.drawImage(this.rough!, -SIZE / 2, -SIZE / 2, SIZE, SIZE);
    if (edge) {
      g.lineWidth = 9;
      g.strokeStyle = "rgba(255, 232, 206, 0.42)";
      g.stroke(edge);
    }
    g.restore();
  }

  private drawCrack(c: Crack, dt: number): boolean {
    const { g } = this;
    c.age += dt;
    const grown = this.calm ? 1 : Math.min(1, c.age / 0.16);
    const dark = Math.max(0, 0.75 - Math.max(0, c.age - 1.2) / 5);
    const hot = Math.max(0, 1 - c.age / 0.9);
    g.lineCap = "round";
    g.beginPath();
    c.points.slice(0, Math.max(2, Math.ceil(c.points.length * grown))).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = `rgba(16, 9, 5, ${dark})`;
    g.lineWidth = 4.5;
    g.stroke();
    if (hot) {
      g.save();
      g.strokeStyle = `rgba(255, 190, 120, ${hot})`;
      g.lineWidth = 2.5;
      g.shadowColor = "#ff9a4a";
      g.shadowBlur = 24;
      g.stroke();
      g.restore();
    }
    return dark > 0;
  }

  /** The core shines once the whole stone is open. */
  private drawGlow(now: number) {
    const { g, core } = this;
    const r = (250 + 260 * core) * (1 + (this.calm ? 0 : 0.08 * Math.sin(now / 260)));
    const light = g.createRadialGradient(0, 0, 10, 0, 0, r);
    light.addColorStop(0, `rgba(255, 248, 230, ${0.95 * core})`);
    light.addColorStop(0.18, `rgba(255, 200, 130, ${0.7 * core})`);
    light.addColorStop(1, "rgba(255, 150, 60, 0)");
    g.save();
    g.globalCompositeOperation = "lighter";
    g.fillStyle = light;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
    g.restore();
  }

  private drawWords(dt: number, z: number): boolean {
    const { g } = this;
    for (const f of this.words) {
      f.age += dt;
      const u = Math.min(1, f.age / 1.3);
      const y = f.y - (60 + 70 * (1 - (1 - u) ** 3)) * z;
      g.save();
      g.globalAlpha = Math.min(1, (1 - u) * 2.4);
      g.font = `600 ${25 * z}px ${this.font}`;
      g.textAlign = "center";
      g.lineWidth = 7 * z;
      g.lineJoin = "round";
      g.strokeStyle = INK;
      g.strokeText(f.text, f.x, y);
      g.fillStyle = f.good ? GLOW : LIGHT;
      g.fillText(f.text, f.x, y);
      g.restore();
    }
    this.words = this.words.filter((f) => f.age < 1.3);
    return this.words.length > 0;
  }

  private drawChips(dt: number): boolean {
    const { g } = this;
    for (const c of this.chips) {
      c.age += dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 1500 * dt;
      c.turn += c.spin * dt;
      const r = c.size;
      g.save();
      g.translate(c.x, c.y);
      g.rotate(c.turn);
      g.globalAlpha = Math.max(0, Math.min(1, 2.2 - c.age * 2));
      g.fillStyle = c.colour;
      g.beginPath();
      g.moveTo(0, -r);
      g.lineTo(r * 0.9, -r * 0.1);
      g.lineTo(r * 0.3, r * 0.8);
      g.lineTo(-r * 0.8, r * 0.4);
      g.fill();
      g.restore();
    }
    this.chips = this.chips.filter((c) => c.age < 1.1);
    return this.chips.length > 0;
  }

  private drawHammer(x: number, y: number) {
    const { g, dpr } = this;
    const z = 0.55 / Math.max(0.55, this.scale);
    g.save();
    g.translate(x, y);
    g.rotate(0.62 - 0.62 * this.swing);
    g.translate(-8, 0);
    g.scale(z, z);
    g.shadowColor = "rgba(30, 14, 6, 0.45)";
    g.shadowBlur = 16 * dpr;
    g.shadowOffsetX = 12 * dpr;
    g.shadowOffsetY = 18 * dpr;
    g.fillStyle = "#8a573b";
    g.beginPath();
    g.roundRect(34, -14, 218, 25, 11);
    g.fill();
    g.shadowColor = "transparent";
    g.fillStyle = "#a96c49";
    g.beginPath();
    g.roundRect(60, -11, 186, 7, 4);
    g.fill();
    g.fillStyle = "#26211f";
    g.fill(new Path2D("M8-58H50L54-20V20Q46 60 0 88 14 50 8 20Z"));
    g.fillStyle = "#6b615a";
    g.fill(new Path2D("M12-55H22V22Q20 50 8 74 18 46 12 20Z"));
    g.restore();
  }
}
