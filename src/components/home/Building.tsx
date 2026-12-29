"use client";

import recorded from "@/content/build-log.json";
import { activeDays, lastDays, longDate, since } from "@/lib/build/history";
import { Seen } from "@/components/Seen";
import tiles from "@/components/Tiles.module.css";
import styles from "./Building.module.css";
import { useBuildLog } from "./useBuildLog";

/** Seven days as bars. A day without a commit is a short stub, so the week can be counted. */
export function WeekBars({ className, letters = true }: { className?: string; letters?: boolean }) {
  const week = lastDays(useBuildLog(), 7);
  const most = Math.max(1, ...week.map((d) => d.count));
  return (
    <Seen className={[styles.bars, className ?? ""].join(" ").trim()}>
      <ol aria-label="Commits on each of the last seven days">
        {week.map((d, i) => (
          <li key={d.date} data-none={d.count ? undefined : ""} style={{ "--h": `${Math.max(3, (d.count / most) * 100)}%`, "--i": i } as React.CSSProperties}>
            <span className="visually-hidden">
              {longDate(d.date)}: {d.count}
            </span>
            <span className={styles.track} aria-hidden="true">
              {letters && d.count > 0 && <b className="num">{d.count}</b>}
              <i />
            </span>
            {letters && <small aria-hidden="true">{d.weekday}</small>}
          </li>
        ))}
      </ol>
    </Seen>
  );
}

/** How many commits there are. */
export function CommitTotal() {
  return useBuildLog().total;
}

/** How Agate is being built, from the project's own git history: the last week, and the newest commits. */
export function Building() {
  const log = useBuildLog();
  const week = lastDays(log, 7).reduce((sum, d) => sum + d.count, 0);
  return (
    <>
      <div className={styles.shipped}>
        <div className={`paper ${tiles.tile} ${styles.week}`}>
          <h3 className={tiles.title}>Commits in seven days</h3>
          <strong className={tiles.figure}>{week}</strong>
          <WeekBars className={styles.weekBars} />
        </div>
        <ol className={`${tiles.tile} ${tiles.plain} ${styles.latest}`} aria-label="The newest commits">
          {log.latest.map((c) => (
            <li key={c.hash}>
              <span className={styles.what}>{c.title}</span>
              <span className={styles.when}>
                <time dateTime={c.at}>
                  {longDate(c.at.slice(0, 10))}, {c.at.slice(11, 16)}
                </time>
                <code className="exact">{c.hash}</code>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>Building since</dt>
          <dd>{longDate(since(log))}</dd>
        </div>
        <div>
          <dt>Commits so far</dt>
          <dd className="num">{log.total}</dd>
        </div>
        <div>
          <dt>Days with commits</dt>
          <dd className="num">{activeDays(log)}</dd>
        </div>
        <div>
          <dt>Automated tests</dt>
          <dd className="num">{log.tests}</dd>
        </div>
      </dl>
      <p className={styles.source}>
        As of {longDate(log.readOn)}.{log.readOn !== recorded.readOn && ` Tests counted on ${longDate(recorded.readOn)}.`}
      </p>
    </>
  );
}
