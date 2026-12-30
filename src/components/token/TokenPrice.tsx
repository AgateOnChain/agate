"use client";

import { useEffect, useRef, useState } from "react";
import type { PriceResponse } from "@/partner/routes/price";
import { periodsFor, type Period } from "@/lib/market/candles";
import { axisPrice, priceDecimals, shortUtc, summarize } from "@/lib/market/chart";
import { signedPercent, usdCompact } from "@/lib/market/format";
import { readAgo } from "@/lib/market/view";
import ex from "../roots/RootsExplorer.module.css";
import { PriceChart } from "./PriceChart";
import { usePrice, type PriceState } from "./usePrice";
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

  /** The period the reader chose. Null until then: the age of the pool decides. */
  const [period, setPeriod] = useState<Period | null>(null);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    // Close enough to be read by the time it is looked at, and no closer: a reader who never scrolls here costs the source nothing.
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: "160px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const { data, switching, error, waiting, now, retry } = usePrice(mint, near, period);
  const found = data && data.status === "found" && data.pool && data.plan ? { ...data, pool: data.pool, plan: data.plan } : null;
  const traded = found && found.candles.length > 0 ? found : null;
  const periods = found && <Periods data={found} chosen={period} now={now} onChange={setPeriod} switching={switching} error={error} waiting={waiting} retry={retry} />;
  const state = traded ? "drawn" : data ? "empty" : error ? "failed" : waiting ? "waiting" : "reading";

  return (
    <section ref={section} className={tokenStyles.block} aria-labelledby="price-title">
      <h2 id="price-title" className={tokenStyles.titleLarge}>
        Price
      </h2>
      <div className={`${tokenStyles.ruled} ${styles.frame}`} data-state={state}>
        {traded && (
          <>
            <Figures data={traded} />
            {periods}
            <div className={styles.views}>
              {/* One switch for both views, so the key that pressed it keeps its place. */}
              <Switch view={view} onChange={setView} />
              <PriceChart
                hidden={view !== "chart"}
                candles={traded.candles}
                step={traded.plan.step}
                label={`Price of ${symbol}, candle by candle`}
                caption={<Caption data={traded} now={now} />}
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
                    <Caption data={traded} now={now} />
                  </p>
                </div>
              )}
            </div>
          </>
        )}

        {!traded && periods}
        {!traded && (
          <div className={styles.message}>
            {/* One line that says where the reading stands. It stays in the page, so a screen reader hears it change. */}
            <p role="status">
              {state === "empty"
                ? found
                  ? `No trades in the last ${found.plan.spanLabel}.`
                  : "There is no price history for this token yet."
                : state === "failed"
                  ? error
                  : waiting
                    ? waiting.message
                    : near && "Loading the price history."}
            </p>
            {state === "empty" && data && (
              <p className="t-label">
                <Credit data={data} now={now} />
              </p>
            )}
            {state === "waiting" && waiting && (
              <p className="t-support">
                <Countdown until={waiting.until} now={now} />
              </p>
            )}
            {state === "failed" && (
              <>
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

type Found = PriceResponse & { pool: NonNullable<PriceResponse["pool"]>; plan: NonNullable<PriceResponse["plan"]> };

type Traded = Found;

/** How long until Agate asks a busy source again. */
function Countdown({ until, now }: { until: number; now: number }) {
  if (until <= now) return "Trying again.";
  return (
    <>
      Trying again in <span className="num">{Math.ceil((until - now) / 1000)}</span> s.
    </>
  );
}

interface PeriodsProps extends Pick<PriceState, "switching" | "error" | "waiting" | "now" | "retry"> {
  data: Found;
  chosen: Period | null;
  onChange: (period: Period) => void;
}

/**
 * How far back the history reaches. The history before stays up while another is read, and a line
 * beside the choice says how that reading stands. A pool too young for a second period gets no choice.
 */
function Periods({ data, chosen, onChange, switching, error, waiting, now, retry }: PeriodsProps) {
  const offered = periodsFor(data.pool.createdAt, data.fetchedAt / 1000);
  // A partner that does not know periods yet does not name the one it answers with.
  if (offered.length < 2 || !data.plan.period) return null;
  const shown = chosen ?? data.plan.period;
  return (
    <div className={styles.periods}>
      <div className={ex.segmented} role="group" aria-label="Period of the price history">
        {offered.map((plan) => (
          <button key={plan.period} type="button" aria-pressed={plan.period === shown} onClick={() => onChange(plan.period)}>
            {plan.spanLabel}
          </button>
        ))}
      </div>
      <p className={styles.reading} role="status">
        {switching && (error ?? waiting?.message ?? "Loading this period.")}
      </p>
      {/* Outside the line above, so that a screen reader does not hear every second. */}
      {switching && !error && waiting && (
        <p className={styles.reading}>
          <Countdown until={waiting.until} now={now} />
        </p>
      )}
      {switching && error && (
        <button type="button" className="btn btn-line btn-small" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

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
          <span className="num">{shortUtc(newest[0])}</span>
        </dd>
      </div>
      <div>
        <dt>Change</dt>
        <dd className="num">{signedPercent(sum.changePct)}</dd>
        <dd className={styles.note}>
          since <span className="num">{shortUtc(sum.from)}</span>
        </dd>
      </div>
      <div>
        <dt>Traded</dt>
        <dd className="num">{usdCompact(sum.volume)}</dd>
        <dd className={styles.note}>
          since <span className="num">{shortUtc(sum.from)}</span>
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
      , updated {readAgo(data.fetchedAt, now)}.
    </>
  );
}

/** The line under the chart or the table: the source, and whether something is missing. */
function Caption({ data, now }: { data: Traded; now: number }) {
  return (
    <>
      <Credit data={data} now={now} />
      {data.dropped > 0 && " Some candles are missing."}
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
