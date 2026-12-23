import { bandRadius, type StoneShape } from "../agate/shape";

/**
 * Lines of the token map. A line leaves its outer end straight towards the core,
 * the way a root grows down, then turns and runs along the band of its inner end
 * until it reaches that end. Lines into one address therefore gather into one
 * stem instead of crossing each other, and no line passes over the core.
 *
 * Everything is worked out on the bands of the stone: a place is a direction
 * from the core and the radius of its band before the outline bends it.
 */

export interface Point {
  x: number;
  y: number;
}

export interface FlowOptions {
  /** How far outside the band of its inner end a line runs, so it stays clear of the addresses standing on that band. */
  lane: number;
  /** Two ends that both lie farther out than this stand on the outermost band. Their line bends towards the core, away from their labels. */
  outerFrom: number;
  /** Moves the line sideways, so the two lines of a pair lie next to each other. */
  off?: number;
  /** Number of sections the line is cut into. All have one length. */
  sections?: number;
}

export interface Flow {
  /** From the end nearer the core to the end farther out, in steps of one length. */
  points: Point[];
  /** True when that is the reverse of the order asked for. */
  flipped: boolean;
}

/** The turn over which a line comes in from its lane to the address it ends at. */
const LANDING = 0.2;
/** Steps the line is worked out in before it is cut into sections of one length. */
const STEPS = 64;

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

interface Place {
  theta: number;
  rho: number;
}

function placeOf(p: Point, shape: StoneShape): Place {
  const r = Math.hypot(p.x, p.y);
  if (r < 1e-9) return { theta: 0, rho: 0 };
  const theta = Math.atan2(p.y, p.x);
  return { theta, rho: r / bandRadius(shape, 1, theta) };
}

export function flowPath(a: Point, b: Point, shape: StoneShape, o: FlowOptions): Flow {
  const pa = placeOf(a, shape);
  const pb = placeOf(b, shape);
  // Equally far out, the ends are ordered by where they stand, so a line and its return line agree on which end is first.
  const flipped = pb.rho < pa.rho || (pb.rho === pa.rho && (b.x < a.x || (b.x === a.x && b.y < a.y)));
  const innerPoint = flipped ? b : a;
  const outerPoint = flipped ? a : b;
  const inner = flipped ? pb : pa;
  const outer = flipped ? pa : pb;

  // Worked out from the outer end inwards, then turned around.
  const raw: Point[] = [];
  if (inner.rho < 1e-6) {
    // Into or out of the core: straight.
    for (let i = 0; i <= STEPS; i++) {
      const k = 1 - i / STEPS;
      raw.push({ x: outerPoint.x * k, y: outerPoint.y * k });
    }
  } else {
    const delta = Math.atan2(Math.sin(inner.theta - outer.theta), Math.cos(inner.theta - outer.theta));
    const span = Math.abs(delta);
    const lane = outer.rho > o.outerFrom && inner.rho > o.outerFrom ? -1.4 * o.lane : o.lane;
    const drop = outer.rho - inner.rho - lane * smooth(span / LANDING);
    for (let i = 0; i <= STEPS; i++) {
      const u = i / STEPS;
      // The turn comes late and the way down early: first towards the core, then along the band.
      const turned = u * u;
      const theta = outer.theta + delta * turned;
      const rho = inner.rho + lane * smooth((span * (1 - turned)) / LANDING) + drop * (1 - u) * (1 - u);
      const r = rho * bandRadius(shape, 1, theta);
      raw.push({ x: Math.cos(theta) * r, y: Math.sin(theta) * r });
    }
  }
  raw.reverse();
  raw[0] = innerPoint;
  raw[raw.length - 1] = outerPoint;

  const points = evenly(raw, Math.max(1, Math.round(o.sections ?? 30)));
  const off = o.off ?? 0;
  if (off !== 0) shift(points, off);
  return { points, flipped };
}

/** The same line again as `sections` pieces of one length. */
function evenly(raw: Point[], sections: number): Point[] {
  const at: number[] = [0];
  for (let i = 1; i < raw.length; i++) at.push(at[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  const total = at[at.length - 1];
  const out: Point[] = [raw[0]];
  let j = 1;
  for (let i = 1; i < sections; i++) {
    const want = (total * i) / sections;
    while (j < raw.length - 1 && at[j] < want) j++;
    const len = at[j] - at[j - 1];
    const k = len > 0 ? (want - at[j - 1]) / len : 0;
    out.push({ x: raw[j - 1].x + (raw[j].x - raw[j - 1].x) * k, y: raw[j - 1].y + (raw[j].y - raw[j - 1].y) * k });
  }
  out.push(raw[raw.length - 1]);
  return out;
}

/** Moves the middle of a line sideways. Its two ends stay where they are. */
function shift(points: Point[], off: number) {
  const n = points.length - 1;
  const moved: Point[] = [];
  for (let i = 1; i < n; i++) {
    const dx = points[i + 1].x - points[i - 1].x;
    const dy = points[i + 1].y - points[i - 1].y;
    const len = Math.hypot(dx, dy) || 1;
    const k = off * smooth((i / n) * 6) * smooth((1 - i / n) * 6);
    moved.push({ x: points[i].x - (dy / len) * k, y: points[i].y + (dx / len) * k });
  }
  for (let i = 1; i < n; i++) points[i] = moved[i - 1];
}

/** The place a share `t` of the way along a line. */
export function flowAt(points: Point[], t: number): Point {
  const n = points.length - 1;
  const f = Math.min(1, Math.max(0, t)) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const k = f - i;
  if (k === 0) return points[i];
  if (k === 1) return points[i + 1];
  return { x: points[i].x + (points[i + 1].x - points[i].x) * k, y: points[i].y + (points[i + 1].y - points[i].y) * k };
}

/** The direction of travel a share `t` of the way along a line, as a unit vector. Corners are rounded. */
export function flowTangent(points: Point[], t: number): Point {
  const n = points.length - 1;
  const f = Math.min(1, Math.max(0, t)) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const k = f - i;
  // The direction at a corner lies between the two pieces that meet there.
  const at = (j: number): Point => {
    const a = points[Math.max(0, j - 1)];
    const b = points[Math.min(n, j + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  };
  const from = at(i);
  const to = at(i + 1);
  const x = from.x + (to.x - from.x) * k;
  const y = from.y + (to.y - from.y) * k;
  const len = Math.hypot(x, y) || 1;
  return { x: x / len, y: y / len };
}

/** How far a point is from a line. */
export function flowDistance(points: Point[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const k = len2 > 0 ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - (a.x + dx * k), y - (a.y + dy * k)));
  }
  return best;
}
