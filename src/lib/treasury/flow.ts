/**
 * Turns amounts into a whole number of lines for the flow figure.
 *
 * The figure draws a fixed number of lines, each worth the same share of the total, so a reader can
 * count them. Shares rarely divide evenly, so the lines are handed out by largest remainder, and a
 * part that is not zero always keeps one line: something that went somewhere is never drawn as nothing.
 */

const ZERO = BigInt(0);

export function allotLines(amounts: readonly bigint[], lines: number): number[] {
  const parts = amounts.map((a) => (a > ZERO ? a : ZERO));
  const total = parts.reduce((a, b) => a + b, ZERO);
  if (total === ZERO || lines <= 0) return parts.map(() => 0);

  const n = BigInt(lines);
  const counts = parts.map((a) => Number((a * n) / total));
  const remainders = parts.map((a) => (a * n) % total);
  let left = lines - counts.reduce((a, b) => a + b, 0);
  const order = parts.map((_, i) => i).sort((a, b) => (remainders[a] === remainders[b] ? a - b : remainders[a] > remainders[b] ? -1 : 1));
  for (const i of order) {
    if (left === 0) break;
    counts[i] += 1;
    left -= 1;
  }

  // A part that is not zero keeps one line. It comes from the fullest part, and among equals from the smallest amount.
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] === ZERO || counts[i] > 0) continue;
    let donor = -1;
    for (let j = 0; j < parts.length; j++) {
      if (counts[j] < 2) continue;
      if (donor === -1 || counts[j] > counts[donor] || (counts[j] === counts[donor] && parts[j] <= parts[donor])) donor = j;
    }
    if (donor === -1) break; // more parts than lines: nothing left to give
    counts[donor] -= 1;
    counts[i] = 1;
  }
  return counts;
}

/**
 * How many of a part's lines continue into a second stage, when `portion` of `whole` moved on.
 * Rounded to the nearest line, at least one when anything moved on, never more than the part has.
 */
export function continuingLines(partLines: number, portion: bigint, whole: bigint): number {
  if (partLines <= 0 || portion <= ZERO || whole <= ZERO) return 0;
  const p = BigInt(partLines);
  const rounded = Number((portion * p * BigInt(2) + whole) / (whole * BigInt(2)));
  return Math.max(1, Math.min(partLines, rounded));
}
