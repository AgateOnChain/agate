/**
 * Moves rows apart that would lie on each other, as little as possible (least squares), and keeps
 * their order. `at` is the middle of a row and `room` its height. The answer is in the order given.
 */
export function spreadRows(rows: { at: number; room: number }[]): number[] {
  const order = rows.map((_, i) => i).sort((a, b) => rows[a].at - rows[b].at || a - b);
  // Take away the room every row needs before it. What is left only has to rise, so neighbours that fall are levelled.
  const need: number[] = [];
  order.forEach((i, k) => need.push(k === 0 ? 0 : need[k - 1] + (rows[order[k - 1]].room + rows[i].room) / 2));
  const levels: { sum: number; n: number }[] = [];
  order.forEach((i, k) => {
    levels.push({ sum: rows[i].at - need[k], n: 1 });
    while (levels.length > 1) {
      const last = levels[levels.length - 1];
      const before = levels[levels.length - 2];
      if (before.sum / before.n <= last.sum / last.n) break;
      levels.pop();
      before.sum += last.sum;
      before.n += last.n;
    }
  });
  const out = new Array<number>(rows.length);
  let k = 0;
  for (const level of levels) for (let j = 0; j < level.n; j++, k++) out[order[k]] = level.sum / level.n + need[k];
  return out;
}
