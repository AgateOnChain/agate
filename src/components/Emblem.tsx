import { emblemPaths } from "@/lib/agate/shape";
import { WORDMARK } from "@/lib/agate/wordmark";
import styles from "./Emblem.module.css";

const PATHS = emblemPaths(100);

// The name's box runs from the top of the tallest letter to the lowest descender. Inter puts
// the middle of that box on the middle of its capitals, so centring the box centres the capitals.
const NAME_BOX = `0 ${-WORDMARK.ascent} ${WORDMARK.width} ${WORDMARK.ascent + WORDMARK.descent}`;
const NAME_WIDTH = `${WORDMARK.width / 1000}em`;
const NAME_HEIGHT = `${(WORDMARK.ascent + WORDMARK.descent) / 1000}em`;

interface Props {
  size?: number;
  /** Bands settle outward from the core once, then rest. */
  animated?: boolean;
  /** Accessible name. Leave out when the emblem sits next to the wordmark. */
  title?: string;
  className?: string;
}

/**
 * The Agate emblem: a cut stone with two bands around its core.
 * It is one colour and takes it from the surrounding text.
 */
export function Emblem({ size = 28, animated = false, title, className }: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={[styles.emblem, animated ? styles.animated : "", className ?? ""].join(" ").trim()}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {PATHS.map((p, i) => (
        <path key={p.tone} d={p.d} fillRule="evenodd" fill="currentColor" style={{ "--band": PATHS.length - 1 - i } as React.CSSProperties} />
      ))}
    </svg>
  );
}

/**
 * The logo: the emblem with the name beside it. The name is the stored outline, so it is the
 * same shape here as in the brand files. It is set at 0.8 of the emblem's height.
 */
export function Wordmark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span className={[styles.wordmark, className ?? ""].join(" ").trim()} style={{ fontSize: size * 0.8 }} role="img" aria-label="Agate">
      <Emblem size={size} />
      <svg viewBox={NAME_BOX} className={styles.name} style={{ width: NAME_WIDTH, height: NAME_HEIGHT }} aria-hidden="true" focusable="false">
        <path d={WORDMARK.d} fill="currentColor" />
      </svg>
    </span>
  );
}
