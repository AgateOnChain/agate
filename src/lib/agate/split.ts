import type { Band, GroundRadii } from "./ground.ts";
import { STONE_COLOURS as C } from "./palette.ts";
import { mulberry32 } from "./shape.ts";

/**
 * A stone that breaks in two: the picture of a private lookup. One half stays open and shows its bands,
 * the other stays shut in its rind. Radii are on a stone of RIM units, the crack on a square of 1000.
 */
export const RIM = 300;
const RIND = 16;
const SHUT = "#5d554e";

/** The bands of the stone, open with its layers or shut, where nothing but the rind can be seen. */
export function splitBands(seed: number, shut: boolean): { radii: GroundRadii; bands: Band[] } {
  if (shut) {
    return {
      radii: { core: 2, calm: 5, track: null, rind: 4, rim: RIM },
      bands: [
        { from: 0, to: 2, colour: SHUT },
        { from: 2, to: RIM, colour: SHUT },
      ],
    };
  }
  const r = mulberry32(seed ^ 77);
  const core = 44 + r() * 46;
  const edge = RIM - RIND;
  const bands: Band[] = [{ from: 0, to: core, colour: C.crystal[0] }];
  for (let at = core; at < edge; ) {
    const to = Math.min(edge, at + 5 + r() * r() * 34);
    const k = r();
    const set = k < 0.62 ? C.glow : k < 0.82 ? C.dark.slice(1) : C.pale;
    bands.push({ from: at, to, colour: set[Math.floor(r() * set.length)] });
    at = to;
  }
  bands.push({ from: edge, to: RIM, colour: "#6b5f55" });
  return { radii: { core, calm: core + 3, track: null, rind: edge, rim: RIM }, bands };
}

/** The line along which a stone breaks, from top to bottom, never far from the middle. */
export function crackOf(seed: number): [number, number][] {
  const r = mulberry32(seed ^ 9);
  const line: [number, number][] = [];
  let x = 500;
  for (let y = -10; y <= 1010; y += 17 + r() * 20) {
    x += (500 - x) * 0.22 + (r() - 0.5) * 30;
    line.push([x, y]);
  }
  line.push([500, 1012]);
  return line;
}
