"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Stone } from "@/components/Stone";
import { signedPercent, usdCompact, usdPrice } from "@/lib/market/format";
import type { TrendingToken } from "@/lib/market/trending";
import { buyerShare, poolAge, poolWhere, readAgo } from "@/lib/market/view";
import { shortAddress } from "@/lib/solana/format";
import styles from "./TrendingRows.module.css";
import { useTrending } from "./useTrending";

const count = (n: number) => n.toLocaleString("en-US");

/** Who traded in the hour: the two counts, and a bar whose dark part is the buyers' share of them. */
function Split({ token }: { token: TrendingToken }) {
  const share = buyerShare(token.buyers1h, token.sellers1h);
  if (share === null) return <span className={styles.split}>Not reported</span>;
  return (
    <span className={styles.split}>
      <span className={styles.splitCounts}>
        <span>
          <span className="num">{count(token.buyers1h ?? 0)}</span> {token.buyers1h === 1 ? "buyer" : "buyers"}
        </span>
        <span>
          <span className="num">{count(token.sellers1h ?? 0)}</span> {token.sellers1h === 1 ? "seller" : "sellers"}
        </span>
      </span>
      <span className={styles.bar} aria-hidden="true">
        <span style={{ transform: `scaleX(${share.toFixed(4)})` }} />
      </span>
    </span>
  );
}

function Row({ token, now }: { token: TrendingToken; now: number }) {
  return (
    <Link href={`/roots/${token.mint}`} className={styles.row}>
      <span className={`num ${styles.rank}`}>{token.rank}</span>
      <span className={styles.token}>
        <Stone seed={token.mint} size={34} className={styles.stone} />
        <span className={styles.names}>
          <span className={styles.name}>{token.name}</span>
          <span className={styles.sub}>
            <span className="exact">{token.symbol}</span>
            <span className="visually-hidden">, mint </span>
            <span className="exact">{shortAddress(token.mint)}</span>
          </span>
        </span>
      </span>
      <span className={`num ${styles.figure} ${styles.price}`}>
        <span className="visually-hidden">Price </span>
        {usdPrice(token.priceUsd)}
      </span>
      <span className={`num ${styles.figure} ${styles.change}`}>
        {signedPercent(token.change1h)}
        <span className={styles.label}> in 1 h</span>
      </span>
      <span className={`num ${styles.figure} ${styles.volume}`}>
        <span className={styles.label}>Volume </span>
        {usdCompact(token.volume1hUsd)}
      </span>
      <Split token={token} />
      <span className={styles.pool}>
        <span>
          <span className={styles.label}>Pool opened </span>
          <span className="num">{poolAge(token.pool, now)}</span>
        </span>
        <span className={styles.where}>{poolWhere(token.pool)}</span>
      </span>
      <span className={`btn btn-line btn-small ${styles.open}`}>
        Open<span className="visually-hidden"> network</span>
      </span>
    </Link>
  );
}

/**
 * The tokens trading hottest on Solana in the last hour, as rows on one surface.
 * Market data from GeckoTerminal, read by Agate's server: nothing here is read from
 * the chain, which is why nothing here is green. Each row opens the token's network.
 */
export function TrendingRows({ limit = 10 }: { limit?: number }) {
  const { data, error, reading, now, retry } = useTrending();
  const wrap = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  // The stones settle and the bars grow once, when the list is first looked at.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setSeen(true), { rootMargin: "0px 0px -12% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const tokens = data ? data.tokens.slice(0, limit) : [];

  return (
    <div ref={wrap} className={styles.wrap} data-seen={seen && data ? "" : undefined}>
      {data && (
        <>
          <div className={styles.cols} aria-hidden="true">
            <span />
            <span>Token</span>
            <span className={styles.right}>Price</span>
            <span className={styles.right}>Last hour</span>
            <span className={styles.right}>Volume</span>
            <span>Traded in the hour</span>
            <span>Pool opened</span>
            <span />
          </div>
          <ol className={styles.list}>
            {tokens.map((t, i) => (
              <li key={t.mint} style={{ "--i": i } as React.CSSProperties}>
                <Row token={t} now={now} />
              </li>
            ))}
          </ol>
          <p className={styles.source}>
            Source:{" "}
            <a className="link" href={data.source.url} target="_blank" rel="noopener noreferrer">
              {data.source.name}
            </a>
            , read {readAgo(data.fetchedAt, now)}. It ranks pools by their trading, and each token&apos;s figures are from its best-ranked pool. A name is whatever a token calls itself, so check the mint. A place on this
            list is not a recommendation.
          </p>
        </>
      )}

      {reading && (
        <div className={styles.waiting} style={{ "--rows": limit } as React.CSSProperties} role="status">
          <p>Reading the last hour from GeckoTerminal.</p>
        </div>
      )}

      {error && (
        <div className={styles.failed} role="status">
          <p>{error}</p>
          <p className="t-support">Agate shows no market figures it could not read.</p>
          <button type="button" className="btn btn-line btn-small" onClick={retry}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
