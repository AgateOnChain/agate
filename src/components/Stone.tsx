import { markOf, markPaths } from "@/lib/agate/shape";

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
 * it is. One colour, taken from the surrounding text.
 */
export function Stone({ seed, size = 32, className }: Props) {
  const paths = markPaths(markOf(seed), 100);
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true" focusable="false">
      {paths.map((d, i) => (
        <path key={i} d={d} fillRule="evenodd" fill="currentColor" style={{ "--band": paths.length - 1 - i } as React.CSSProperties} />
      ))}
    </svg>
  );
}
