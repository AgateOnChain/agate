"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PriceResponse } from "@/app/api/token/[mint]/price/route";
import { axisPrice, priceDecimals, shortUtc, sizeLabel, summarize } from "@/lib/market/chart";
import { signedPercent, usdCompact } from "@/lib/market/format";
import { poolWhere, readAgo } from "@/lib/market/view";
import ex from "../roots/RootsExplorer.module.css";
import { PriceChart } from "./PriceChart";
import { usePrice } from "./usePrice";
import tokenStyles from "./Token.module.css";
import styles from "./TokenPrice.module.css";

type View = "chart" | "table";

/**
 * A token's price history, candle by candle. Market data from GeckoTerminal, read by Agate's
 * server: nothing here is read from the chain, which is why nothing here is green. The source
 * allows few readings, so the history is read only once the reader comes near this section.
 */
export function TokenPrice({ mint, symbol }: { mint: string; symbol: string }) {
  const section = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const [view, setView] = useState<View>("chart");

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    // Close enough to be read by the time it is looked at, and no closer: a reader who never scrolls here costs the source nothing.
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: "160px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const { data, error, waiting, now, retry } = usePrice(mint, near);
  const found = data && data.status === "found" && data.pool && data.plan ? { ...data, pool: data.pool, plan: data.plan } : null;
  const traded = found && found.candles.length > 0 ? found : null;
  const state = traded ? "drawn" : data ? "empty" : error ? "failed" : waiting ? "waiting" : "reading";

  return (
    <section ref={section} className={tokenStyles.block} aria-labelledby="price-title">
      <h2 id="price-title" className={tokenStyles.titleLarge}>
        Price
      </h2>
      <p className={tokenStyles.intro}>
        Read from GeckoTerminal for the top pool it lists for this token
        {found && (
          <>
            :{" "}
            <Link className="link" href={`/roots/${found.pool.address}`}>
              {poolWhere(found.pool)}
            </Link>
          </>
        )}
        . Another pool can trade at another price. This is a record of past trades, not a forecast.
      </p>

      <div className={`${tokenStyles.ruled} ${styles.frame}`} data-state={state}>
        {traded && (
          <>
            <Figures data={traded} />
            <div className={styles.views}>
              {/* One switch for both views, so the key that pressed it keeps its place. */}
              <Switch view={view} onChange={setView} />
              <PriceChart
                hidden={view !== "chart"}
                candles={traded.candles}
                step={traded.plan.step}
                label={`Price of ${symbol}, candle by candle`}
                caption={(size) => <Caption data={traded} now={now} size={size} drawn />}
              />
              {view === "table" && (
                <div className={styles.figure}>
                  <div className={styles.bar}>
                    <p className={styles.count}>
                      {traded.candles.length} candles of {traded.plan.stepLabel}, newest first
                    </p>
                  </div>
                  <Table data={traded} />
                  <p className={styles.source}>
                    <Caption data={traded} now={now} size={traded.plan.step} />
                  </p>
                </div>
              )}
            </div>
          </>
        )}

        {!traded && (
          <div className={styles.message}>
            {/* One line that says where the reading stands. It stays in the page, so a screen reader hears it change. */}
            <p role="status">
              {state === "empty"
                ? found
                  ? `GeckoTerminal reports no trades in this pool for the last ${found.plan.spanLabel}, so there is no price history to draw.`
                  : "GeckoTerminal lists no pool for this token, so there is no price history to draw. A token can trade somewhere the source does not cover."
                : state === "failed"
                  ? error
                  : waiting
                    ? waiting.message
                    : near && "Reading the price history from GeckoTerminal."}
            </p>
            {state === "empty" && data && (
              <p className="t-label">
                <Credit data={data} now={now} />
              </p>
            )}
            {state === "waiting" && waiting && (
              <p className="t-support">
                {waiting.until > now ? (
                  <>
                    Agate asks again in <span className="num">{Math.ceil((waiting.until - now) / 1000)}</span> s. Nothing is shown until the history is read.
                  </>
                ) : (
                  "Asking again."
                )}
              </p>
            )}
            {state === "failed" && (
              <>
                <p className="t-support">Agate shows no market figures it could not read.</p>
                <button type="button" className="btn btn-line btn-small" onClick={retry}>
                  Try again
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

type Traded = PriceResponse & { pool: NonNullable<PriceResponse["pool"]>; plan: NonNullable<PriceResponse["plan"]> };

/** What the candles add up to. The change is the one figure here that Agate works out itself. */
function Figures({ data }: { data: Traded }) {
  const sum = summarize(data.candles, data.plan.step);
  if (!sum) return null;
  const newest = data.candles[data.candles.length - 1];
  return (
    <dl className={styles.figures}>
      <div>
        <dt>Last price</dt>
        <dd className="num">{axisPrice(sum.close, priceDecimals(data.candles))}</dd>
        <dd className={styles.note}>
          close of the newest candle, <span className="num">{shortUtc(newest[0])}</span>
        </dd>
      </div>
      <div>
        <dt>Change</dt>
        <dd className="num">{signedPercent(sum.changePct)}</dd>
        <dd className={styles.note}>
          since the first open shown, <span className="num">{shortUtc(sum.from)}</span>. Worked out by Agate.
        </dd>
      </div>
      <div>
        <dt>Traded</dt>
        <dd className="num">{usdCompact(sum.volume)}</dd>
        <dd className={styles.note}>
          in the {data.candles.length} candles shown, each {data.plan.stepLabel}
        </dd>
      </div>
    </dl>
  );
}

function Switch({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  return (
    <div className={`${ex.segmented} ${styles.switch}`} role="group" aria-label="Show the price history as">
      <button type="button" aria-pressed={view === "chart"} onClick={() => onChange("chart")}>
        Chart
      </button>
      <button type="button" aria-pressed={view === "table"} onClick={() => onChange("table")}>
        Table
      </button>
    </div>
  );
}

/** Where the figures are from and when they were read. The source asks to be named next to its data. */
function Credit({ data, now }: { data: PriceResponse; now: number }) {
  return (
    <>
      Source:{" "}
      <a className="link" href={data.source.url} target="_blank" rel="noopener noreferrer">
        {data.source.name}
      </a>
      , read {readAgo(data.fetchedAt, now)}.
    </>
  );
}

/** The text under the chart or the table: the source, what a candle is, and what was left out. */
function Caption({ data, now, size, drawn }: { data: Traded; now: number; size: number; drawn?: boolean }) {
  const joined = size > data.plan.step;
  return (
    <>
      <Credit data={data} now={now} /> Up to {data.plan.spanLabel} in candles of {sizeLabel(size)}
      {joined && `, which Agate joined from the source's candles of ${data.plan.stepLabel} to fit this screen. The table lists those one by one`}. Prices and volume in US dollars, times in UTC.
      {drawn && " A hollow candle closed at or above its open, a filled one below it. The bars at the foot are volume, drawn against the busiest candle."}
      {data.dropped > 0 && ` ${data.dropped} ${data.dropped === 1 ? "entry" : "entries"} of the source's answer could not be read as a candle and ${data.dropped === 1 ? "is" : "are"} left out.`}
    </>
  );
}

/** Every candle of the source as a row. The same figures as the chart, for reading, copying and screen readers. */
function Table({ data }: { data: Traded }) {
  const rows = [...data.candles].reverse();
  const decimals = priceDecimals(data.candles);
  return (
    <div className={styles.tableWrap} role="region" aria-label="Price history as a table" tabIndex={0}>
      <table className={styles.table}>
        <caption className="visually-hidden">
          Candles of {data.plan.stepLabel}, newest first. Prices and volume in US dollars, times in UTC.
        </caption>
        <thead>
          <tr>
            <th scope="col">Candle from</th>
            <th scope="col">Open</th>
            <th scope="col">High</th>
            <th scope="col">Low</th>
            <th scope="col">Close</th>
            <th scope="col">Volume</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([time, open, high, low, close, volume]) => (
            <tr key={time}>
              <th scope="row" className="num">
                {shortUtc(time)}
              </th>
              <td className="num">{axisPrice(open, decimals)}</td>
              <td className="num">{axisPrice(high, decimals)}</td>
              <td className="num">{axisPrice(low, decimals)}</td>
              <td className="num">{axisPrice(close, decimals)}</td>
              <td className="num">{usdCompact(volume)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
