import type { Candle } from "./candles";
import { usdCompact, usdPrice } from "./format";

/**
 * The arithmetic of the price chart: which candles fit the screen, where each one
 * sits, and where the axes put their lines. Nothing here draws or reads anything,
 * so all of it can be checked without a browser.
 */

const HOUR = 3600;
const DAY = 86400;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => n.toString().padStart(2, "0");
const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** The sizes a candle can be drawn in, in seconds. */
const SIZES = [300, 900, 1800, HOUR, 2 * HOUR, 4 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY];
/** The narrowest a candle is drawn, in pixels. Below this its body cannot be told from its wick. */
const MIN_SLOT = 6;
/** A history is laid out as if it had at least this many candles: three candles are not three walls. */
const MIN_SLOTS = 24;

/**
 * The size of candle that fits the width: the source's own when each candle has room, otherwise the
 * next larger size a reader knows that is a whole number of the source's candles.
 */
export function candleSize(step: number, spanSeconds: number, plotWidth: number, minSlot = MIN_SLOT): number {
  const fitting = SIZES.filter((size) => size % step === 0);
  const needed = (spanSeconds * minSlot) / Math.max(1, plotWidth);
  return fitting.find((size) => size >= needed) ?? fitting[fitting.length - 1] ?? step;
}

/**
 * Joins candles of `step` seconds into candles of `size` seconds, cut at round times in UTC:
 * the first open, the last close, the highest high, the lowest low and the volumes added up.
 */
export function mergeCandles(candles: Candle[], step: number, size: number): Candle[] {
  if (size <= step) return candles;
  const out: Candle[] = [];
  for (const [time, open, high, low, close, volume] of candles) {
    const start = Math.floor(time / size) * size;
    const last = out[out.length - 1];
    if (last && last[0] === start) {
      last[2] = Math.max(last[2], high);
      last[3] = Math.min(last[3], low);
      last[4] = close;
      last[5] += volume;
    } else {
      out.push([start, open, high, low, close, volume]);
    }
  }
  return out;
}

export interface Summary {
  /** Start of the first candle and end of the last, in seconds. */
  from: number;
  to: number;
  open: number;
  close: number;
  high: number;
  low: number;
  /** Traded in all candles together, in US dollars. */
  volume: number;
  /** From the first open to the last close, in percent. Worked out by Agate from the source's candles. */
  changePct: number | null;
}

/** What the candles add up to. `size` is how many seconds one of them covers. */
export function summarize(candles: Candle[], size: number): Summary | null {
  if (candles.length === 0) return null;
  let high = -Infinity;
  let low = Infinity;
  let volume = 0;
  for (const c of candles) {
    high = Math.max(high, c[2]);
    low = Math.min(low, c[3]);
    volume += c[5];
  }
  const open = candles[0][1];
  const last = candles[candles.length - 1];
  return { from: candles[0][0], to: last[0] + size, open, close: last[4], high, low, volume, changePct: open > 0 ? ((last[4] - open) / open) * 100 : null };
}

/**
 * Round prices between `low` and `high` for the lines of the price axis, about `target` of them,
 * with the number of decimals that tells them apart.
 */
export function priceTicks(low: number, high: number, target = 4): { values: number[]; decimals: number } {
  const range = high - low;
  if (!(range > 0) || !Number.isFinite(range)) return { values: [low], decimals: 2 };
  const raw = range / target;
  const magnitude = Math.floor(Math.log10(raw));
  // Written as decimal text and read back, a power of ten is the nearest number to it. Multiplied out, 10 ** -4 is not.
  const norm = raw / Number(`1e${magnitude}`);
  const lead = norm < 1.5 ? 1 : norm < 2.25 ? 2 : norm < 3.5 ? 2.5 : norm < 7.5 ? 5 : 10;
  const step = Number(`${lead}e${magnitude}`);
  const exponent = magnitude + (lead === 10 ? 1 : 0);
  const decimals = Math.min(20, Math.max(0, -exponent) + (lead === 2.5 && exponent < 1 ? 1 : 0));

  let first = Math.ceil(low / step);
  let last = Math.floor(high / step);
  // A division that lands a hair beside a whole number must not cost the line at the edge.
  if ((first - 1) * step >= low * (1 - 1e-12)) first -= 1;
  if ((last + 1) * step <= high * (1 + 1e-12)) last += 1;
  const values: number[] = [];
  for (let k = first; k <= last && values.length < 12; k += 1) values.push(Number((k * step).toFixed(Math.min(20, decimals + 2))));
  return { values: values.length > 0 ? values : [low], decimals };
}

/** The distances between two marks of the time axis, in seconds. */
const TICK_STEPS = [900, 1800, HOUR, 2 * HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 30 * DAY];

/**
 * Round times in UTC between `from` and `to` for the time axis, at most `maxTicks` of them.
 * A mark at midnight carries the date, every other the time of day.
 */
export function timeTicks(from: number, to: number, maxTicks: number): { time: number; label: string }[] {
  for (const every of TICK_STEPS) {
    const first = Math.ceil(from / every) * every;
    const count = first > to ? 0 : Math.floor((to - first) / every) + 1;
    if (count > maxTicks) continue;
    return Array.from({ length: count }, (_, i) => {
      const time = first + i * every;
      const d = new Date(time * 1000);
      const label = every >= DAY || time % DAY === 0 ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` : `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`;
      return { time, label };
    });
  }
  return [];
}

/** A candle size in words, such as "4 hours". */
export function sizeLabel(seconds: number): string {
  if (seconds % DAY === 0) return plural(seconds / DAY, "day");
  if (seconds % HOUR === 0) return plural(seconds / HOUR, "hour");
  return plural(Math.round(seconds / 60), "minute");
}

/** A time in UTC without its year, such as "3 Dec, 04:05 UTC". The same on the server and in every browser. */
export function shortUtc(unix: number): string {
  const d = new Date(unix * 1000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

/** One candle as a sentence, for a reader who cannot see the chart. */
export function candleWords(candle: Candle, size: number): string {
  const [time, open, high, low, close, volume] = candle;
  return `${shortUtc(time)}, ${sizeLabel(size)}: open ${usdPrice(open)}, high ${usdPrice(high)}, low ${usdPrice(low)}, close ${usdPrice(close)}, volume ${usdCompact(volume)}`;
}

/** A price as the axis writes it: always with the same number of decimals, so its labels line up. */
export function axisPrice(value: number, decimals: number): string {
  const digits = Math.min(20, Math.max(0, decimals));
  return "$" + value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/**
 * The decimals to write every price of a history with: enough to give its lowest price four digits
 * that count, so the prices of a column line up and a figure under a moving cursor keeps its width.
 */
export function priceDecimals(candles: Candle[]): number {
  let low = Infinity;
  for (const c of candles) low = Math.min(low, c[3]);
  return Math.min(18, Math.max(2, 3 - Math.floor(Math.log10(low))));
}

export interface ChartBox {
  width: number;
  height: number;
}

/** Where one candle is drawn, in pixels from the top left of the chart. */
export interface Mark {
  /** The middle of the candle. */
  x: number;
  /** It closed at or above its open. Drawn hollow. */
  rising: boolean;
  wickTop: number;
  wickBottom: number;
  bodyTop: number;
  bodyHeight: number;
  volumeTop: number;
  volumeHeight: number;
}

export interface ChartLayout {
  /** Seconds each drawn candle covers: the source's step, or a multiple of it on a narrow screen. */
  size: number;
  /** The candles as drawn, oldest first. One mark each. */
  candles: Candle[];
  marks: Mark[];
  bodyWidth: number;
  /** The strip the prices are drawn in. */
  plot: { left: number; top: number; width: number; height: number };
  /** The strip below it for the volume bars. */
  volume: { top: number; height: number };
  /** Width of the strip at the right that holds the price labels. Any price of the chart fits it with one decimal more. */
  gutter: number;
  /** The decimals the price axis is written with. */
  decimals: number;
  /** The period the width stands for, in seconds. */
  from: number;
  to: number;
  priceTicks: { value: number; y: number; label: string }[];
  /** Each label is centred on its mark, except where that would take it out of the plot. */
  timeTicks: { time: number; x: number; label: string; anchor: "start" | "middle" | "end" }[];
}

/** Room under the chart for the time labels. */
export const CHART_AXIS = 24;
const TOP = 8;
const GAP = 10;
/** About the width of a character of the axis labels, in pixels. */
const CHAR = 7;
/** The room a label of the cursor keeps on each side of its text. */
const LABEL_PAD = 7;
/** How near a label of an axis may come to one of the cursor's before it makes way. */
const LABEL_AIR = 6;

/**
 * Places `source`, candles of `step` seconds oldest first, in a chart of the given size.
 * Time runs to the right and ends at the newest candle, prices rise upwards on a linear scale.
 */
export function layoutChart(source: Candle[], step: number, box: ChartBox): ChartLayout | null {
  if (source.length === 0 || !(box.width > 0) || !(box.height > 0)) return null;

  let high = -Infinity;
  let low = Infinity;
  for (const c of source) {
    high = Math.max(high, c[2]);
    low = Math.min(low, c[3]);
  }
  // Some air above and below. The scale never shows less than a hundredth of the price, so a price
  // that barely moves is drawn as nearly flat, and one that never moved still has a range to draw.
  const air = Math.max((high - low) * 0.08, high * 0.005);
  const ceiling = high + air;
  const floor = Math.max(0, low - air);

  // From the top: the prices, a gap, the volume bars, the time labels.
  const inner = box.height - CHART_AXIS - TOP;
  const volumeHeight = Math.round(inner * 0.18);
  const plotHeight = inner - volumeHeight - GAP;
  // A taller chart has room for more lines: about one for every 56 pixels.
  const ticks = priceTicks(floor, ceiling, Math.max(2, Math.round(plotHeight / 56)));
  const labels = ticks.values.map((v) => axisPrice(v, ticks.decimals));

  // The price under the cursor is written one digit finer than the lines. The longest such price is the highest,
  // and no label of a line is longer than it.
  const longest = axisPrice(ceiling, ticks.decimals + 1).length;
  const gutter = Math.min(Math.ceil(longest * CHAR + 2 * LABEL_PAD), Math.floor(box.width * 0.45));
  const plot = { left: 0, top: TOP, width: box.width - gutter, height: plotHeight };
  const volume = { top: plot.top + plot.height + GAP, height: volumeHeight };

  const span = Math.max(source[source.length - 1][0] + step - source[0][0], MIN_SLOTS * step);
  const size = candleSize(step, span, plot.width);
  const candles = mergeCandles(source, step, size);
  const to = candles[candles.length - 1][0] + size;
  const from = Math.min(candles[0][0], to - MIN_SLOTS * size);
  const slot = (plot.width * size) / (to - from);
  // An odd width around a centre on half a pixel keeps every candle the same and its edges sharp.
  const wide = Math.max(1, Math.min(13, Math.floor(slot * 0.64)));
  const bodyWidth = wide % 2 === 0 ? wide - 1 : wide;

  const y = (price: number) => plot.top + ((ceiling - price) / (ceiling - floor)) * plot.height;
  const busiest = candles.reduce((n, c) => Math.max(n, c[5]), 0);
  const marks: Mark[] = candles.map(([time, open, top, bottom, close, traded]) => {
    // A candle that opened and closed at one price still gets a line to be seen by, kept inside the strip.
    const bodyHeight = Math.max(1, y(Math.min(open, close)) - y(Math.max(open, close)));
    const bodyTop = Math.min(y(Math.max(open, close)), plot.top + plot.height - bodyHeight);
    const tall = busiest > 0 && traded > 0 ? Math.max(1, (traded / busiest) * volume.height) : 0;
    return {
      x: Math.floor(plot.left + ((time - from) / size + 0.5) * slot) + 0.5,
      rising: close >= open,
      wickTop: y(top),
      wickBottom: y(bottom),
      bodyTop,
      bodyHeight,
      volumeTop: volume.top + volume.height - tall,
      volumeHeight: tall,
    };
  });

  return {
    size,
    candles,
    marks,
    bodyWidth,
    plot,
    volume,
    gutter,
    decimals: ticks.decimals,
    from,
    to,
    priceTicks: ticks.values.map((value, i) => ({ value, y: y(value), label: labels[i] })),
    timeTicks: timeTicks(from, to, Math.floor(plot.width / 64)).map((tick) => {
      const x = plot.left + ((tick.time - from) / (to - from)) * plot.width;
      const half = (tick.label.length * CHAR) / 2;
      return { ...tick, x, anchor: x - half < plot.left ? "start" : x + half > plot.left + plot.width ? "end" : "middle" };
    }),
  };
}

/** From where to where the label of a mark of the time axis reaches. */
function reach(tick: ChartLayout["timeTicks"][number]): [number, number] {
  const wide = tick.label.length * CHAR;
  if (tick.anchor === "start") return [tick.x, tick.x + wide];
  if (tick.anchor === "end") return [tick.x - wide, tick.x];
  return [tick.x - wide / 2, tick.x + wide / 2];
}

/** What the cursor writes onto the two axes, and which of the axes' own labels make way for it. */
export interface CursorLabels {
  /** The height of the cursor's level and of its price label: the close of the candle under it, kept inside the price strip. */
  y: number;
  /** The close, one digit finer than the axis. Its label fills the strip beside the plot at that height. */
  price: string;
  /** The candle's time in UTC, under the candle. */
  time: { text: string; left: number; width: number };
  /** Lines of the price axis, by value, whose labels the price label would sit on. */
  hiddenPrices: number[];
  /** Marks of the time axis, by time, whose labels the time label would sit on. */
  hiddenTimes: number[];
}

export function cursorLabels(layout: ChartLayout, index: number, boxWidth: number): CursorLabels {
  const { plot } = layout;
  const mark = layout.marks[index];
  const candle = layout.candles[index];

  // The label is 19 pixels high around its level, and stays inside the strip.
  const close = mark.rising ? mark.bodyTop : mark.bodyTop + mark.bodyHeight;
  const y = Math.min(plot.top + plot.height - 9, Math.max(plot.top + 9, close));

  const time = shortUtc(candle[0]).replace(" UTC", "");
  const timeWidth = time.length * CHAR + 2 * LABEL_PAD;
  const left = Math.min(boxWidth - timeWidth, Math.max(0, mark.x - timeWidth / 2));

  return {
    y,
    price: axisPrice(candle[4], layout.decimals + 1),
    time: { text: time, left, width: timeWidth },
    hiddenPrices: layout.priceTicks.filter((tick) => Math.abs(tick.y - y) < 16).map((tick) => tick.value),
    hiddenTimes: layout.timeTicks
      .filter((tick) => {
        const [from, to] = reach(tick);
        return to > left - LABEL_AIR && from < left + timeWidth + LABEL_AIR;
      })
      .map((tick) => tick.time),
  };
}

/** The candle nearest to a horizontal position. -1 when there is none. */
export function nearestMark(layout: ChartLayout, x: number): number {
  const { marks } = layout;
  if (marks.length === 0) return -1;
  let lo = 0;
  let hi = marks.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (marks[mid].x < x) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 && x - marks[lo - 1].x <= marks[lo].x - x ? lo - 1 : lo;
}

const STEPS = new Map<string, number>([
  ["ArrowLeft", -1],
  ["ArrowDown", -1],
  ["ArrowRight", 1],
  ["ArrowUp", 1],
  ["PageDown", -10],
  ["PageUp", 10],
  ["Home", -Infinity],
  ["End", Infinity],
]);

/** Where a key moves the cursor from candle `index` of `count`. Null for a key that is not the chart's to answer. */
export function cursorStep(index: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  const by = STEPS.get(key);
  if (by === undefined) return null;
  return Math.min(count - 1, Math.max(0, index + by));
}
