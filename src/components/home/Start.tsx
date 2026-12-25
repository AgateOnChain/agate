import Image from "next/image";
import Link from "next/link";
import tiles from "@/components/Tiles.module.css";
import { markOf, markPaths } from "@/lib/agate/shape";
import styles from "./Start.module.css";

/*
 * The two things anyone can do here at once: play the stone open and follow a wallet. They are the first tiles
 * under the headline, so both are seen before anything is scrolled. Their pictures carry no figures.
 */

/** Marks on the stone in the order they are hit. Places are in the units of the game: 1000 to a side, 0 in the middle. */
const MARKS = [
  { x: -270, y: -58, wait: 0.24 },
  { x: -96, y: 122, wait: 0.62 },
  { x: -76, y: -132, wait: 1 },
];

const WAYS = [
  { d: "M20 34C84 34 96 90 160 90", at: 0 },
  { d: "M8 90C70 90 92 90 160 90", at: 1.9 },
  { d: "M20 146C84 146 96 90 160 90", at: 1.1 },
  { d: "M160 90C224 90 236 46 304 46", at: 2.4 },
  { d: "M160 90C224 90 236 134 304 134", at: 0.6 },
];

const ENDS = [
  { x: 20, y: 34, size: 26 },
  { x: 8, y: 90, size: 20 },
  { x: 20, y: 146, size: 32 },
  { x: 304, y: 46, size: 34 },
  { x: 304, y: 134, size: 22 },
];

function Mark({ seed, x, y, size, plate }: { seed: string; x: number; y: number; size: number; plate: string }) {
  return (
    <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 100})`}>
      <circle cx="50" cy="50" r="50" className={plate} />
      {markPaths(markOf(seed), 100).map((d) => (
        <path key={d} d={d} fillRule="evenodd" />
      ))}
    </g>
  );
}

export function PlayTile({ className }: { className?: string }) {
  return (
    <Link href="/play" className={`ground ${tiles.tile} ${styles.play} ${className ?? ""}`}>
      <span className={styles.stone} aria-hidden="true">
        <Image src="/play/stone.webp" alt="" width={960} height={960} sizes="(max-width: 640px) 320px, 560px" loading="eager" />
        <svg viewBox="-500 -500 1000 1000" focusable="false">
          {MARKS.map((m, i) => (
            <g key={m.x} transform={`translate(${m.x} ${m.y})`}>
              <g className={styles.mark} style={{ "--i": i, "--wait": 1 + m.wait * 2 } as React.CSSProperties}>
                <circle r="66" className={styles.rim} />
                <circle r="56" className={styles.disc} />
                <circle r="9" className={styles.rim} />
                <g className={styles.ring}>
                  <circle r="66" />
                  <circle r="66" />
                </g>
              </g>
            </g>
          ))}
        </svg>
      </span>
      <h2 className={styles.title}>Play the stone open</h2>
      <p className={styles.text}>A rhythm game. Hit each mark when its ring closes. No account, no wallet.</p>
      <span className={`btn btn-primary ${styles.go}`}>Play now</span>
    </Link>
  );
}

export function WalletTile({ className }: { className?: string }) {
  return (
    <Link href="/roots" className={`${tiles.tile} ${tiles.deep} ${styles.wallet} ${className ?? ""}`}>
      <h2 className={styles.title}>Track any wallet</h2>
      <p className={styles.text}>What it holds, who funded it and where its value went. Press Watch and it stays on your list.</p>
      <span className={styles.foot}>
        <span className={`btn btn-primary ${styles.go}`}>Open a wallet</span>
        <svg className={styles.ways} viewBox="-8 14 330 152" aria-hidden="true" focusable="false">
          {WAYS.map((w) => (
            <g key={w.d} style={{ "--at": `${-w.at}s` } as React.CSSProperties}>
              <path d={w.d} className={styles.way} />
              <circle r="4.5" className={styles.bead} style={{ offsetPath: `path("${w.d}")` }} />
            </g>
          ))}
          {ENDS.map((e) => (
            <Mark key={`${e.x} ${e.y}`} seed={`${e.x} ${e.y}`} {...e} plate={styles.plate} />
          ))}
          <Mark seed="wallet" x={160} y={90} size={78} plate={styles.plate} />
        </svg>
      </span>
    </Link>
  );
}
