import { betweenRadii, groundRadii, stoneBands, type Band, type GroundRadii } from "@/lib/agate/ground";
import type { StoneShape } from "@/lib/agate/shape";
import { createGroundPainter, paintPlainGround, type GroundPainter } from "./groundPainter";

/** How long a stone takes to grow to a new size, in milliseconds. */
const GROW = 1100;
/** The least time between two pictures while only the light on the stone moves, in milliseconds. */
const GLEAM = 48;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const same = (a: GroundRadii, b: GroundRadii) => a.rim === b.rim && a.calm === b.calm && a.core === b.core && a.track?.[0] === b.track?.[0];

interface View {
  w: number;
  h: number;
  dpr: number;
  cam: { x: number; y: number; z: number };
  shape: StoneShape;
  seed: number;
}

/**
 * The stone under a network: how large it is right now, and its picture.
 * Both networks use it, the one of a token and the one of a wallet.
 */
export class StoneGround {
  /** The stone as it is drawn right now. Null before the first address is placed. */
  now: GroundRadii | null = null;
  private from: GroundRadii | null = null;
  private to: GroundRadii | null = null;
  private since = 0;
  private bands: Band[] = [];
  private seed: number | null = null;
  private painter: GroundPainter | null = null;
  private drawn = "";
  private drawnAt = 0;

  /** Uses this canvas from here on. */
  attach(canvas: HTMLCanvasElement) {
    this.painter = createGroundPainter(canvas);
    this.drawn = "";
  }

  detach() {
    this.painter?.dispose();
    this.painter = null;
  }

  /** The size the stone should have. It grows there, the first time from the size of its crystal alone. */
  aim(want: GroundRadii, at: number) {
    if (this.to && same(this.to, want)) return;
    this.from = this.now ?? groundRadii({ core: want.core, calm: 0, edge: null });
    this.to = want;
    this.since = at;
  }

  /** Moves the stone on. True while it is still growing. */
  step(at: number, seed: number, reduced: boolean): boolean {
    if (!this.to || (this.now === this.to && this.seed === seed)) return false;
    const t = reduced || !this.from ? 1 : Math.min(1, Math.max(0, (at - this.since) / GROW));
    this.now = t >= 1 || !this.from ? this.to : betweenRadii(this.from, this.to, easeInOut(t));
    this.bands = stoneBands(this.now, seed);
    this.seed = seed;
    this.drawn = "";
    return t < 1;
  }

  /** Draws the stone on its own canvas when it changed or its light moved on. False when it has to be drawn without a graphics card. */
  paint(v: View, at: number, reduced: boolean): boolean {
    if (!this.now || v.w === 0 || v.h === 0) return true;
    const key = `${v.cam.x},${v.cam.y},${v.cam.z},${v.w},${v.h},${v.dpr}`;
    if (key === this.drawn && (reduced || at - this.drawnAt < GLEAM)) return true;
    const unit = this.now.core / 46;
    if (!this.painter?.paint({ ...v, radii: this.now, bands: this.bands, unit, time: reduced ? null : at / 1000 })) return false;
    this.drawn = key;
    this.drawnAt = at;
    return true;
  }

  /** The stone as plain bands, on a canvas that is already moved to its middle and scaled. */
  paintPlain(ctx: CanvasRenderingContext2D, shape: StoneShape) {
    if (this.now) paintPlainGround(ctx, shape, this.now, this.bands);
  }
}
