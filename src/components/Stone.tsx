import { STONE_COLOURS } from "@/lib/agate/palette";
import { markOf, markPaths, seedOf } from "@/lib/agate/shape";

const { dark, glow } = STONE_COLOURS;
/** Bands from the rim inwards. Neighbours always differ, and every one stands out from the pale page. */
const COLOURS = [
  [dark[4], glow[2], dark[0], glow[4]],
  [glow[1], dark[2], glow[3], dark[0]],
  [dark[1], glow[4], glow[0], glow[2]],
  [glow[2], dark[0], glow[4], dark[3]],
];

interface Props {
  /** What the stone is drawn from: an address. The same text always draws the same stone. */
  seed: string;
  size?: number;
  className?: string;
}

/**
 * The mark of an address: a small stone in the family of the emblem, with its own rings and
 * its core off the middle in its own direction. It stands where another site would show a
 * token's logo. Agate loads no pictures from elsewhere, and a logo is whatever a token says
 * it is. Its colours are layers of the agate and say nothing about the token.
 */
export function Stone({ seed, size = 32, className }: Props) {
  const paths = markPaths(markOf(seed), 100);
  const colours = COLOURS[seedOf(seed) % COLOURS.length];
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      {paths.map((d, i) => (
        <path key={i} d={d} fillRule="evenodd" fill={colours[i % colours.length]} style={{ "--band": paths.length - 1 - i } as React.CSSProperties} />
      ))}
    </svg>
  );
}
