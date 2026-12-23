/**
 * How market figures from a third party are written. These are approximate
 * numbers for reading, so they pass through floating point. Amounts read from
 * the chain never do: see lib/solana/format.
 */

const NOT_REPORTED = "Not reported";
const usable = (n: number | null): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const four = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4, useGrouping: false });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 });
const tenth = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** A price in dollars: whole dollars from a thousand up, cents from one dollar up, four significant digits below. Never an exponent. */
export function usdPrice(n: number | null): string {
  if (!usable(n)) return NOT_REPORTED;
  if (n === 0) return "$0";
  if (n < 1e-12) return "under $0.000000000001";
  if (n >= 999.995) return "$" + whole.format(n);
  if (n >= 0.99995) return "$" + cents.format(n);
  const text = four.format(n);
  const decimals = text.includes(".") ? text.length - text.indexOf(".") - 1 : 0;
  return "$" + (decimals >= 2 ? text : cents.format(n));
}

/** An amount in dollars shortened to three significant digits, such as $2.23M. */
export function usdCompact(n: number | null): string {
  if (!usable(n)) return NOT_REPORTED;
  return "$" + compact.format(n);
}

/** A change in percent with its direction. A change that would show as 0.0 is written as no change. */
export function signedPercent(n: number | null): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return NOT_REPORTED;
  const size = Math.abs(n);
  if (size < 0.05) return "0%";
  return (n > 0 ? "+" : "\u2212") + (size >= 99.95 ? whole.format(size) : tenth.format(size)) + "%";
}
