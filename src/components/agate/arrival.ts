import { alpha, STONE } from "@/lib/agate/palette";

/** How long a transfer that just came in is shown, in milliseconds. */
const LASTS = 4200;
/** How long it takes along its line. */
const FLIES = 1500;
/** Between two transfers that came in together, so they are seen one after the other. */
const APART = 420;
/** So many are staggered. The rest of a large batch comes with the last of them. */
const MOST = 9;

interface Point {
  x: number;
  y: number;
}

/** The lines on which something just arrived, each with the moment it starts. */
export class Arrivals {
  private starts = new Map<string, number>();

  /** Shows these lines, one after the other. */
  add(lines: string[], now: number) {
    lines.forEach((id, i) => this.starts.set(id, now + Math.min(i, MOST) * APART));
  }

  /** Forgets what is over. True while something is still to be drawn. */
  tidy(now: number): boolean {
    for (const [id, at] of this.starts) if (now - at > LASTS) this.starts.delete(id);
    return this.starts.size > 0;
  }

  /** Milliseconds since this line's transfer set off. Null when there is none, or not yet. */
  age(id: string, now: number): number | null {
    const at = this.starts.get(id);
    return at === undefined || now < at ? null : now - at;
  }
}

/**
 * A transfer that just came in: a bright bead with a tail runs along its line the way the tokens went,
 * and two rings open where it ends. `at` is the point on the line in that direction, 0 at the sender.
 * Without motion a ring stands around the receiver for the same time.
 */
export function drawArrival(ctx: CanvasRenderingContext2D, at: (t: number) => Point, colour: string, unit: number, age: number, still: boolean) {
  const end = at(1);
  if (still) {
    ctx.beginPath();
    ctx.arc(end.x, end.y, 15 * unit, 0, Math.PI * 2);
    ctx.strokeStyle = colour;
    ctx.lineWidth = 2.4 * unit;
    ctx.stroke();
    return;
  }
  const p = age / FLIES;
  if (p < 1.18) {
    const TAIL = 12;
    for (let k = TAIL; k >= 0; k--) {
      const raw = p - k * 0.015;
      if (raw < 0 || raw > 1) continue;
      const t = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
      const spot = at(t);
      const near = 1 - k / (TAIL + 1);
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, (2 + 4.4 * near) * unit, 0, Math.PI * 2);
      ctx.fillStyle = k === 0 ? STONE.pearl : alpha(colour, 0.75 * near);
      ctx.fill();
    }
  }
  for (const begins of [FLIES * 0.94, FLIES * 1.3]) {
    const q = (age - begins) / (LASTS - FLIES * 1.3);
    if (q <= 0 || q >= 1) continue;
    const out = 1 - Math.pow(1 - q, 3);
    ctx.beginPath();
    ctx.arc(end.x, end.y, (7 + out * 24) * unit, 0, Math.PI * 2);
    ctx.strokeStyle = alpha(colour, 1 - q);
    ctx.lineWidth = (2.8 - 2 * q) * unit;
    ctx.stroke();
  }
}
