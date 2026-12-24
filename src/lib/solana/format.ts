/**
 * Exact amount handling. Everything here works on BigInt base units.
 * Floats appear only in `approx`, which exists for drawing and never for display.
 */

export function toBig(v: string | bigint | number | null | undefined): bigint {
  if (typeof v === "bigint") return v;
  if (v === null || v === undefined || v === "") return BigInt(0);
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v)) throw new RangeError("unsafe integer amount");
    return BigInt(v);
  }
  if (!/^-?\d+$/.test(v)) throw new SyntaxError(`not an integer amount: ${v}`);
  return BigInt(v);
}

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export interface FormatOptions {
  /** Maximum fraction digits to show. Defaults to all significant digits (up to the mint's decimals). */
  maxFraction?: number;
  /** Keep at least this many fraction digits. */
  minFraction?: number;
  /** Prefix positive numbers with "+". */
  sign?: boolean;
}

/**
 * Formats base units as an exact decimal string. When `maxFraction` cuts
 * digits the value is truncated toward zero, never rounded up, so a displayed
 * amount is never larger than the amount on chain.
 */
export function formatUnits(amount: string | bigint, decimals: number, opts: FormatOptions = {}): string {
  let v = toBig(amount);
  const negative = v < BigInt(0);
  if (negative) v = -v;
  const base = BigInt(10) ** BigInt(decimals);
  const whole = v / base;
  let frac = decimals > 0 ? (v % base).toString().padStart(decimals, "0") : "";
  const max = opts.maxFraction ?? decimals;
  const min = opts.minFraction ?? 0;
  if (frac.length > max) frac = frac.slice(0, max);
  frac = frac.replace(/0+$/, "");
  if (frac.length < min) frac = frac.padEnd(min, "0");
  const body = group(whole.toString()) + (frac ? "." + frac : "");
  const isZero = whole === BigInt(0) && !/[1-9]/.test(frac);
  if (negative && !isZero) return "-" + body;
  if (opts.sign && !isZero) return "+" + body;
  return body;
}

/**
 * Compact display for dense rows: at most `sig` significant fraction digits
 * for small values, two for values above one, with K/M/B for large values.
 * The full value is always available through `formatUnits`.
 */
export function formatCompact(amount: string | bigint, decimals: number): string {
  let v = toBig(amount);
  const negative = v < BigInt(0);
  if (negative) v = -v;
  const base = BigInt(10) ** BigInt(decimals);
  const whole = v / base;
  const sign = negative ? "-" : "";
  const steps: Array<[bigint, string]> = [
    [BigInt(1_000_000_000), "B"],
    [BigInt(1_000_000), "M"],
    [BigInt(1_000), "K"],
  ];
  for (const [step, suffix] of steps) {
    if (whole >= step) {
      // two fraction digits of the scaled value, truncated
      const scaled = (v * BigInt(100)) / (base * step);
      const int = scaled / BigInt(100);
      const frac = (scaled % BigInt(100)).toString().padStart(2, "0").replace(/0+$/, "");
      return `${sign}${group(int.toString())}${frac ? "." + frac : ""}${suffix}`;
    }
  }
  if (whole >= BigInt(1)) return sign + formatUnits(v, decimals, { maxFraction: 2 });
  if (v === BigInt(0)) return "0";
  // below one: keep four significant digits
  const frac = (v % base).toString().padStart(decimals, "0");
  const firstSig = frac.search(/[1-9]/);
  const cut = Math.min(decimals, firstSig + 4);
  return sign + "0." + frac.slice(0, cut).replace(/0+$/, "");
}

/** Float approximation in whole units. For drawing only. */
export function approx(amount: string | bigint, decimals: number): number {
  const v = toBig(amount);
  const base = BigInt(10) ** BigInt(decimals);
  return Number(v / base) + Number(v % base) / Number(base);
}

/**
 * Share of `part` in `whole` as a percentage string with `digits` fraction
 * digits, computed in integers and truncated. Returns null when the
 * denominator is zero, so the caller has to handle "no supply" explicitly.
 */
export function percentOf(part: string | bigint, whole: string | bigint, digits = 2): string | null {
  const p = toBig(part);
  const w = toBig(whole);
  if (w === BigInt(0)) return null;
  const scale = BigInt(10) ** BigInt(digits);
  const scaled = (p * BigInt(100) * scale) / w;
  const negative = scaled < BigInt(0);
  const abs = negative ? -scaled : scaled;
  const int = abs / scale;
  const frac = digits > 0 ? "." + (abs % scale).toString().padStart(digits, "0") : "";
  return `${negative ? "-" : ""}${int}${frac}`;
}

/** Parses a user-entered decimal into base units. Returns null for anything that is not a plain non-negative decimal. */
export function parseUnits(input: string, decimals: number): bigint | null {
  const s = input.trim().replace(/,/g, "");
  if (!/^\d*(\.\d*)?$/.test(s) || s === "" || s === ".") return null;
  const [w = "", f = ""] = s.split(".");
  if (f.length > decimals) return null;
  return BigInt((w || "0") + f.padEnd(decimals, "0"));
}

export function shortAddress(address: string, head = 4, tail = 4): string {
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

const DAY = 86400;

/** Relative time in plain words, from Unix seconds. */
export function timeAgo(unix: number | null, now = Date.now() / 1000): string {
  if (unix === null) return "time unknown";
  const d = Math.max(0, Math.floor(now - unix));
  if (d < 60) return "just now";
  if (d < 3600) return `${Math.floor(d / 60)} min ago`;
  if (d < DAY) return `${Math.floor(d / 3600)} h ago`;
  if (d < DAY * 30) return `${Math.floor(d / DAY)} d ago`;
  if (d < DAY * 365) return `${Math.floor(d / (DAY * 30))} mo ago`;
  return `${Math.floor(d / (DAY * 365))} y ago`;
}

/** Absolute UTC timestamp, stable between server and client. */
export function utcStamp(unix: number | null): string {
  if (unix === null) return "Time not reported";
  const d = new Date(unix * 1000);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const p = (n: number) => n.toString().padStart(2, "0");
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} UTC`;
}

/** A share of the supply as text, without trailing zeros. */
export function shareText(amount: bigint, supply: bigint | null): string | null {
  if (supply === null) return null;
  const p = percentOf(amount, supply, 2);
  if (p === null) return null;
  const short = p.replace(/\.?0+$/, "") || "0";
  // Something is not nothing: a balance too small for two decimals still shows.
  return short === "0" && amount > BigInt(0) ? "under 0.01%" : `${short}%`;
}
