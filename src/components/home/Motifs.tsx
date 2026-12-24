import { markOf, markPaths } from "@/lib/agate/shape";
import { Seen } from "@/components/Seen";
import styles from "./Motifs.module.css";

/*
 * Small moving pictures for the tiles of the home page. Each one shows a kind of thing and no figure:
 * they carry no numbers and no addresses, and the words beside them say what they mean.
 */

const HOLDERS = [100, 82, 71, 46, 38, 27, 21, 14];

/** Holders from the largest down. */
export function Shares({ className }: { className?: string }) {
  return (
    <Seen className={[styles.shares, className ?? ""].join(" ").trim()}>
      {HOLDERS.map((w, i) => (
        <i key={i} style={{ "--w": `${w}%`, "--i": i } as React.CSSProperties} />
      ))}
    </Seen>
  );
}

/** One round between two looks at the chain. The ring fills in the time a round takes, then starts again. */
export function Round({ seconds, className }: { seconds: number; className?: string }) {
  return (
    <svg className={[styles.round, className ?? ""].join(" ").trim()} viewBox="0 0 120 120" style={{ "--round": `${seconds}s` } as React.CSSProperties} aria-hidden="true" focusable="false">
      <circle cx="60" cy="60" r="50" className={styles.ring} />
      <circle cx="60" cy="60" r="50" pathLength={1} className={styles.filled} transform="rotate(-90 60 60)" />
      <circle cx="60" cy="60" r="7" className={styles.dot} />
    </svg>
  );
}

/** As many cut stones as the list has places, one after the other. */
export function Stones({ count, className }: { count: number; className?: string }) {
  return (
    <Seen className={[styles.stones, className ?? ""].join(" ").trim()}>
      {Array.from({ length: count }, (_, i) => (
        <svg key={i} viewBox="0 0 100 100" style={{ "--i": i } as React.CSSProperties} aria-hidden="true" focusable="false">
          {markPaths(markOf(`place ${i + 1}`), 100).map((d) => (
            <path key={d} d={d} fillRule="evenodd" />
          ))}
        </svg>
      ))}
    </Seen>
  );
}

/** Tokens leaving the pool on the left and going back into it on the right. */
export function Trades({ className }: { className?: string }) {
  return (
    <div className={[styles.trades, className ?? ""].join(" ").trim()} aria-hidden="true">
      <svg viewBox="0 0 320 180" focusable="false">
        {[
          { d: "M160 90C120 90 104 34 28 34", way: "buy", at: 0 },
          { d: "M160 90C110 90 92 90 20 90", way: "buy", at: 1.7 },
          { d: "M160 90C120 90 104 146 28 146", way: "buy", at: 0.8 },
          { d: "M292 34C216 34 200 90 160 90", way: "sell", at: 1.2 },
          { d: "M300 90C228 90 210 90 160 90", way: "sell", at: 2.3 },
          { d: "M292 146C216 146 200 90 160 90", way: "sell", at: 0.3 },
        ].map((l) => (
          <g key={l.d} className={styles[l.way]} style={{ "--at": `${-l.at}s` } as React.CSSProperties}>
            <path d={l.d} />
            <circle r="5.5" style={{ offsetPath: `path("${l.d}")` }} />
          </g>
        ))}
        <g transform="translate(118 48) scale(0.84)" className={styles.core}>
          {markPaths(markOf("pool"), 100).map((d) => (
            <path key={d} d={d} fillRule="evenodd" />
          ))}
        </g>
      </svg>
    </div>
  );
}

/** One stone after another, back to where the first funds came from. */
export function Trace({ className }: { className?: string }) {
  const stones = [
    { x: 6, y: 56, size: 66, seed: "wallet" },
    { x: 122, y: 24, size: 52, seed: "sender" },
    { x: 214, y: 76, size: 58, seed: "origin" },
  ];
  return (
    <Seen className={[styles.trace, className ?? ""].join(" ").trim()}>
      <svg viewBox="0 0 280 160" aria-hidden="true" focusable="false">
        <path className={styles.way} pathLength={1} d="M39 89C74 89 90 50 148 50S206 105 243 105" />
        {stones.map((s, i) => (
          <g key={s.seed} transform={`translate(${s.x} ${s.y}) scale(${s.size / 100})`}>
            <g className={styles.stone} style={{ "--i": i } as React.CSSProperties}>
              <circle cx="50" cy="50" r="46" className={styles.plate} />
              {markPaths(markOf(s.seed), 100).map((d) => (
                <path key={d} d={d} fillRule="evenodd" />
              ))}
            </g>
          </g>
        ))}
      </svg>
    </Seen>
  );
}
