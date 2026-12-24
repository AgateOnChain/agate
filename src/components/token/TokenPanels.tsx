"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { kindLabel, type GEdge } from "@/lib/graph/model";
import { readNote } from "@/lib/solana/coverage";
import { formatCompact, formatUnits, shareText, timeAgo, utcStamp } from "@/lib/solana/format";
import type { Concentration, HolderGroup } from "@/lib/token/holders";
import type { TokenNode } from "@/lib/token/network";
import { Address } from "../Address";
import { nameOf, orbAccount, solscanAccount } from "../roots/naming";
import { PanelHead } from "../roots/panels";
import { GAP_NOTE } from "../roots/notes";
import type { Arrived, Slice } from "../roots/useRoots";
import ex from "../roots/RootsExplorer.module.css";
import type { TokenSelection } from "./TokenCanvas";
import { LaunchSection, LaunchSummary } from "./TokenLaunch";
import type { LaunchState } from "./useLaunch";
import type { TokenReading } from "./useToken";
import { titleOf, type TokenView } from "./view";
import styles from "./TokenNetwork.module.css";

const ZERO = BigInt(0);

const pct = (v: string | null) => (v === null ? "n/a" : `${v.replace(/\.?0+$/, "") || "0"}%`);

/** The length of a bar. What exists stays visible. */
const barWidth = (amount: bigint, largest: bigint) => (largest > ZERO ? `${Math.max(0.6, Number((amount * BigInt(10000)) / largest) / 100)}%` : "0%");

/** Whether an address is one only a program can move tokens out of. */
const isHub = (n: TokenNode) => n.tier === "hub";

// --- overview: nothing selected ------------------------------------------------

export function TokenOverview({
  view,
  slice,
  arrived,
  keyed,
  balancesFailed,
  conc,
  holdersError,
  launch,
  onLoadMore,
  onSelect,
  onOpenLaunch,
}: {
  view: TokenView;
  slice: Slice | undefined;
  arrived: Arrived;
  keyed: boolean;
  balancesFailed: boolean;
  /** The largest owners. Null while they are being read, and when that failed: then `holdersError` says why. */
  conc: Concentration | null;
  holdersError: string | null;
  launch: LaunchState;
  onLoadMore: () => void;
  onSelect: (s: TokenSelection | null) => void;
  onOpenLaunch: () => void;
}) {
  const { net, symbol, decimals } = view;
  const cov = slice?.coverage;
  const drawn = net.nodes.size - 1;
  // Before the first page is in, nothing is known. That is not the same as nothing.
  const waiting = !slice || (slice.status === "loading" && slice.txs.length === 0);
  const count = (n: number) => (waiting ? <span aria-label="Not read yet">…</span> : n);
  const read = [...net.nodes.values()].filter((n) => n.tier !== "core" && n.balance !== null).length;
  return (
    <div className={ex.panelBody}>
      <h2 className={ex.panelTitle}>Overview</h2>
      <dl className={ex.stats}>
        <div>
          <dt>Addresses drawn</dt>
          <dd className="num">{count(drawn)}</dd>
        </div>
        <div>
          <dt>Transfers</dt>
          <dd className="num">{count(net.stats.movements)}</dd>
        </div>
        <div>
          <dt>Buyers</dt>
          <dd className={`num ${styles.bought}`}>{count(net.swaps.buyers.length)}</dd>
        </div>
        <div>
          <dt>Sellers</dt>
          <dd className={`num ${styles.sold}`}>{count(net.swaps.sellers.length)}</dd>
        </div>
      </dl>

      <div className={ex.block}>
        <h3>Largest owners</h3>
        {conc ? (
          <OwnerRows short groups={conc.groups.slice(0, FEW_OWNERS)} view={view} onSelect={onSelect} />
        ) : (
          <p className="t-label" role="status">
            {holdersError ?? "Reading who holds the most. For a widely held token this can take up to a minute."}
          </p>
        )}
        <button type="button" className="btn btn-primary btn-small" onClick={() => onSelect({ type: "node", id: view.mint })}>
          See who holds {symbol}
        </button>
      </div>

      <Trades view={view} arrived={arrived} waiting={waiting} onSelect={onSelect} />

      <LaunchSummary state={launch} onOpen={onOpenLaunch} />

      <div className={ex.block}>
        <h3>Period loaded</h3>
        <p className="num">{net.span.first ? `${utcStamp(net.span.first)} to ${utcStamp(net.span.last)}` : "Nothing loaded yet"}</p>
        {slice?.cursor ? (
          <button type="button" className="btn btn-quiet btn-small" onClick={onLoadMore} disabled={slice.status === "loading"}>
            {slice.status === "loading" ? "Loading older activity" : "Load older activity"}
          </button>
        ) : (
          slice?.status === "ready" && <p className="t-label">This is the full history of this token.</p>
        )}
      </div>

      {net.burned > ZERO && (
        <div className={ex.block}>
          <h3>Burned in this period</h3>
          <p className={styles.figure}>
            <span className={`num ${styles.burnText}`}>{formatCompact(net.burned, decimals)}</span>
            <small>{symbol}</small>
          </p>
        </div>
      )}

      <div className={ex.block}>
        <h3>What was read</h3>
        <ul className={ex.notes}>
          <li>Finalized transactions on Solana mainnet, read through {keyed ? "a keyed RPC provider" : "public RPC endpoints, which are slow and rate limited"}.</li>
          {cov && readNote(cov) && <li>{readNote(cov)}</li>}
          {arrived.gaps > 0 && <li>{GAP_NOTE}</li>}
          {net.stats.failed > 0 && (
            <li>
              {net.stats.failed} failed {net.stats.failed === 1 ? "transaction is" : "transactions are"} not counted.
            </li>
          )}
          {net.hidden > 0 && (
            <li>
              {net.hidden} more {net.hidden === 1 ? "address" : "addresses"} moved smaller amounts and {net.hidden === 1 ? "is" : "are"} not drawn.
            </li>
          )}
          {!waiting && (
            <li>
              Balances were read for {read} of {drawn} addresses, from the largest accounts of this token and those that appear in the loaded transfers.
              {balancesFailed ? " The last read failed, so some stay marked as not read." : ""}
            </li>
          )}
          <li>
            A buyer is an address whose own swap left it with more {symbol}, a seller one it left with less. A purchase a relayer signed for someone else is not counted for either.
          </li>
        </ul>
      </div>
    </div>
  );
}

/** The largest owners, the largest first. A bar is as long as what the owner holds, measured against the largest. */
function OwnerRows({ groups, view, short, onSelect }: { groups: HolderGroup[]; view: TokenView; short?: boolean; onSelect: (s: TokenSelection | null) => void }) {
  const largest = groups[0]?.amount ?? ZERO;
  return (
    <ol className={styles.holders} data-short={short || undefined}>
      {groups.map((g, i) => {
        const id = g.owner ?? g.accounts[0];
        const inner = (
          <>
            <span className={`num ${styles.rank}`}>{i + 1}</span>
            <span className={styles.who}>
              <span>{titleOf(id, view)}</span>
              <small className={short ? "visually-hidden" : undefined}>{g.owner === null ? "Owner not reported" : g.programHeld ? "Controlled by a program" : "Wallet"}</small>
            </span>
            <span className={`num ${styles.amount}`}>{formatCompact(g.amount, view.decimals)}</span>
            <span className={`num ${styles.share}`}>{pct(g.share)}</span>
            <span className={styles.meter} aria-hidden="true">
              <span data-held={g.programHeld || undefined} style={{ width: barWidth(g.amount, largest) }} />
            </span>
          </>
        );
        return (
          <li key={id}>
            {view.net.nodes.has(id) ? (
              <button type="button" onClick={() => onSelect({ type: "node", id })}>
                {inner}
              </button>
            ) : (
              <Link href={`/roots/${id}`}>{inner}</Link>
            )}
          </li>
        );
      })}
    </ol>
  );
}

const FEW_OWNERS = 5;
const FEW_TRADES = 7;

/** Every purchase and sale of the loaded period, the newest first. A row selects the address when it is drawn, and opens it otherwise. */
function Trades({ view, arrived, waiting, onSelect }: { view: TokenView; arrived: Arrived; waiting: boolean; onSelect: (s: TokenSelection | null) => void }) {
  const [all, setAll] = useState(false);
  const { trades } = view.net.swaps;
  const shown = all ? trades : trades.slice(0, FEW_TRADES);
  return (
    <div className={ex.block}>
      <h3>Latest trades</h3>
      {trades.length === 0 ? (
        <p className="t-label">{waiting ? "Reading the newest transactions." : "No address bought or sold through a swap of its own in the loaded period."}</p>
      ) : (
        <ul className={styles.trades}>
          {shown.map((t) => {
            const inner = (
              <>
                <span className={styles.side}>{t.side === "buy" ? "Bought" : "Sold"}</span>
                <span className="num">{formatCompact(t.amount, view.decimals)}</span>
                <span className={styles.name}>{titleOf(t.id, view)}</span>
                <span className={`num ${styles.when}`}>{timeAgo(t.at).replace(" ago", "")}</span>
              </>
            );
            return (
              <li key={`${t.sig}:${t.id}`} data-side={t.side} data-new={arrived.sigs.has(t.sig) || undefined}>
                {view.net.nodes.has(t.id) ? (
                  <button type="button" onClick={() => onSelect({ type: "node", id: t.id })}>
                    {inner}
                  </button>
                ) : (
                  <Link href={`/roots/${t.id}`} title="Not drawn in the picture. Opens this address.">
                    {inner}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!all && trades.length > shown.length && (
        <button type="button" className={ex.textButton} onClick={() => setAll(true)}>
          Show all {trades.length}
        </button>
      )}
    </div>
  );
}

// --- the token in the middle: who holds how much -------------------------------

export function HoldersPanel({
  view,
  token,
  tokenError,
  onRetry,
  conc,
  launch,
  onSelect,
  onClose,
}: {
  view: TokenView;
  token: TokenReading | null;
  tokenError: string | null;
  onRetry: () => void;
  conc: Concentration | null;
  launch: LaunchState;
  onSelect: (s: TokenSelection | null) => void;
  onClose: () => void;
}) {
  const { net, symbol, decimals, supply } = view;
  const [allOthers, setAllOthers] = useState(false);

  // Addresses in the picture that are not among the largest accounts, with a balance that was read.
  const others = useMemo(
    () =>
      [...net.nodes.values()]
        .filter((n) => n.tier !== "core" && n.rank === null && n.balance !== null && n.balance > ZERO)
        .sort((a, b) => (a.balance === b.balance ? 0 : a.balance! > b.balance! ? -1 : 1)),
    [net],
  );
  const largest = conc?.groups[0]?.amount ?? others[0]?.balance ?? ZERO;
  const rest = conc?.all ? Math.max(0, 100 - Number(conc.all)).toFixed(2) : null;
  const walletsShare = conc?.all && conc.programHeld ? Math.max(0, Number(conc.all) - Number(conc.programHeld)).toFixed(2) : null;

  return (
    <div className={ex.panelBody}>
      <PanelHead title={`Who holds ${symbol}`} onClose={onClose} />
      {supply !== null && (
        <p className="t-support num">
          Total supply {formatUnits(supply, decimals, { maxFraction: 0 })} {symbol}
        </p>
      )}

      {conc ? (
        <>
          <ul className={styles.split}>
            <li>
              <i data-part="held" />
              <span>In accounts a program controls</span>
              <span className="num">{pct(conc.programHeld)}</span>
            </li>
            <li>
              <i data-part="wallets" />
              <span>In the other largest accounts</span>
              <span className="num">{pct(walletsShare)}</span>
            </li>
            <li>
              <i data-part="rest" />
              <span>Everyone else</span>
              <span className="num">{pct(rest)}</span>
            </li>
          </ul>
          <p className="t-label">
            The crystal in the middle shows these three parts. Counted from the {token?.holders?.holders.length ?? conc.groups.length} largest token accounts, merged per owner. An account a program controls, such as a pool, usually holds tokens for many people.
          </p>
          <div className={ex.block}>
            <h3>Largest owners</h3>
            <OwnerRows groups={conc.groups} view={view} onSelect={onSelect} />
          </div>
        </>
      ) : token?.holdersError ? (
        <div className={ex.block}>
          <h3>Largest owners</h3>
          <p className="t-support">
            <strong>The largest accounts could not be read.</strong> {token.holdersError}
          </p>
          <button type="button" className="btn btn-line btn-small" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : tokenError ? (
        <div className={ex.block}>
          <p className={ex.errorText}>{tokenError}</p>
          <button type="button" className="btn btn-line btn-small" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : (
        <p className="t-label" role="status">
          Reading the largest accounts. For a widely held token this can take up to a minute.
        </p>
      )}

      {others.length > 0 && (
        <div className={ex.block}>
          <h3>{conc ? "Other addresses in this picture" : "Addresses in this picture"}</h3>
          <ol className={styles.holders}>
            {(allOthers ? others : others.slice(0, 8)).map((n, i) => (
              <li key={n.id}>
                <button type="button" onClick={() => onSelect({ type: "node", id: n.id })}>
                  <span className={`num ${styles.rank}`}>{i + 1}</span>
                  <span className={styles.who}>
                    <span>{titleOf(n.id, view)}</span>
                    <small>{isHub(n) ? "Controlled by a program" : n.bought > n.sold ? "Bought in this period" : n.sold > n.bought ? "Sold in this period" : kindLabel(n.kind)}</small>
                  </span>
                  <span className={`num ${styles.amount}`}>{formatCompact(n.balance!, decimals)}</span>
                  <span className={`num ${styles.share}`}>{shareText(n.balance!, supply) ?? ""}</span>
                  <span className={styles.meter} aria-hidden="true">
                    <span data-held={isHub(n) || undefined} style={{ width: barWidth(n.balance!, largest) }} />
                  </span>
                </button>
              </li>
            ))}
          </ol>
          {!allOthers && others.length > 8 && (
            <button type="button" className={ex.textButton} onClick={() => setAllOthers(true)}>
              Show all {others.length}
            </button>
          )}
          <p className="t-label">
            What their token accounts from the loaded transfers hold now. An address can keep more {symbol} in an account that did not appear there.
          </p>
        </div>
      )}

      <LaunchSection state={launch} view={view} onSelect={onSelect} />
    </div>
  );
}

// --- one address ---------------------------------------------------------------

export function TokenNodePanel({ view, node, onSelect, onClose }: { view: TokenView; node: TokenNode; onSelect: (s: TokenSelection | null) => void; onClose: () => void }) {
  const { net, symbol, decimals, supply, meta } = view;
  const [allPairs, setAllPairs] = useState(false);
  const naming = nameOf(node.id, meta);
  const share = node.balance !== null ? shareText(node.balance, supply) : null;

  // Everyone this address exchanged the token with, the heaviest first.
  const pairs = useMemo(() => {
    const byOther = new Map<string, { other: string; out?: GEdge; in?: GEdge; total: bigint }>();
    for (const e of net.edges.values()) {
      if (e.from !== node.id && e.to !== node.id) continue;
      const other = e.from === node.id ? e.to : e.from;
      const row = byOther.get(other) ?? { other, total: ZERO };
      if (e.from === node.id) row.out = e;
      else row.in = e;
      row.total += e.assets.get(view.mint)?.amount ?? ZERO;
      byOther.set(other, row);
    }
    return [...byOther.values()].sort((a, b) => (a.total === b.total ? 0 : a.total > b.total ? -1 : 1));
  }, [net, node.id, view.mint]);
  const amountOf = (e: GEdge | undefined) => (e ? formatCompact(e.assets.get(view.mint)?.amount ?? ZERO, decimals) : null);

  return (
    <div className={ex.panelBody}>
      <PanelHead title={naming.title} onClose={onClose} />
      <p className={ex.kindLine}>
        <span className={`chip ${isHub(node) ? "chip-held" : ""}`}>{kindLabel(node.kind)}</span>
        {node.rank !== null && <span className="chip">Largest accounts, no. {node.rank}</span>}
      </p>
      <div className={ex.block}>
        <Address value={node.id} full />
        {naming.source && <p className="t-label">Name source: {naming.source}</p>}
      </div>
      {isHub(node) && (
        <p className="t-support">Only a program can move what this account holds. A pool, a vault or a bonding curve usually holds tokens for many people, so it is not one holder.</p>
      )}

      <div className={ex.block}>
        <h3>Holds now</h3>
        {node.balance !== null ? (
          <>
            <p className={styles.figure}>
              <span className="num">{formatUnits(node.balance, decimals, { maxFraction: 2 })}</span>
              <small>{symbol}</small>
            </p>
            {share && <p className="t-support num">{share} of the total supply</p>}
            <p className="t-label">
              {node.rank !== null
                ? "From the largest token accounts of this token."
                : `From its token accounts in the loaded transfers. It can keep more ${symbol} in an account that did not appear there.`}
            </p>
          </>
        ) : (
          <p className="t-label">Not read. Agate reads the balances of up to 100 token accounts per picture, the heaviest first.</p>
        )}
      </div>

      <div className={ex.block}>
        <h3>In the loaded period</h3>
        {node.txCount === 0 ? (
          <p className="t-label">No transfer of {symbol} in the loaded transactions.</p>
        ) : (
          <>
            <ul className={ex.totals}>
              <li>
                <span className={`num ${ex.pos}`}>{formatCompact(node.received, decimals)}</span>
                <span>{symbol}</span>
                <span className="t-label">received</span>
              </li>
              <li>
                <span className="num">{formatCompact(node.sent, decimals)}</span>
                <span>{symbol}</span>
                <span className="t-label">sent</span>
              </li>
            </ul>
            <ul className={`${ex.notes} ${styles.facts}`}>
              {node.bought > ZERO && (
                <li className="num">
                  Its own swaps left it with {formatCompact(node.bought, decimals)} {symbol} more.
                </li>
              )}
              {node.sold > ZERO && (
                <li className="num">
                  Its own swaps left it with {formatCompact(node.sold, decimals)} {symbol} less.
                </li>
              )}
              {node.passThrough && <li>In every loaded transaction it passed on exactly what it received, as a router or an intermediate account of an aggregator does.</li>}
              <li className="num">
                {node.txCount} {node.txCount === 1 ? "transaction" : "transactions"}, the latest {timeAgo(node.last)}.
              </li>
            </ul>
          </>
        )}
      </div>

      {pairs.length > 0 && (
        <div className={ex.block}>
          <h3>Exchanged {symbol} with</h3>
          <ul className={styles.pairs}>
            {(allPairs ? pairs : pairs.slice(0, 6)).map((p) => (
              <li key={p.other}>
                <button type="button" className={styles.name} onClick={() => onSelect({ type: "node", id: p.other })}>
                  {p.other === view.mint ? (p.out ? "Burned" : "Newly minted") : titleOf(p.other, view)}
                </button>
                <span className={styles.flows}>
                  {p.in && (
                    <button type="button" className={ex.textButton} onClick={() => onSelect({ type: "edge", id: p.in!.id })}>
                      <span className="num">received {amountOf(p.in)}</span>
                    </button>
                  )}
                  {p.out && (
                    <button type="button" className={ex.textButton} onClick={() => onSelect({ type: "edge", id: p.out!.id })}>
                      <span className="num">sent {amountOf(p.out)}</span>
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {!allPairs && pairs.length > 6 && (
            <button type="button" className={ex.textButton} onClick={() => setAllPairs(true)}>
              Show all {pairs.length}
            </button>
          )}
        </div>
      )}

      <div className={ex.actions}>
        <Link className="btn btn-primary btn-small" href={`/roots/${node.id}`}>
          Open this address
        </Link>
      </div>
      <p className={ex.external}>
        <a className="link" href={solscanAccount(node.id)} target="_blank" rel="noreferrer">
          Solscan
        </a>
        <a className="link" href={orbAccount(node.id)} target="_blank" rel="noreferrer">
          Orb
        </a>
      </p>
    </div>
  );
}

// --- the same picture as tables ------------------------------------------------

export function TokenList({ view, selection, onSelect }: { view: TokenView; selection: TokenSelection | null; onSelect: (s: TokenSelection | null) => void }) {
  const { net, decimals, supply, symbol } = view;
  const nodes = useMemo(
    () =>
      [...net.nodes.values()]
        .filter((n) => n.tier !== "core")
        .sort((a, b) => {
          if ((a.rank ?? Infinity) !== (b.rank ?? Infinity)) return (a.rank ?? Infinity) - (b.rank ?? Infinity);
          const x = a.balance ?? ZERO;
          const y = b.balance ?? ZERO;
          if (x !== y) return x > y ? -1 : 1;
          const v = a.received + a.sent;
          const u = b.received + b.sent;
          return v === u ? 0 : v > u ? -1 : 1;
        }),
    [net],
  );
  const edges = useMemo(() => [...net.edges.values()].sort((a, b) => (b.last ?? 0) - (a.last ?? 0)), [net]);
  if (nodes.length === 0) return <div className={ex.listEmpty}>No addresses to list.</div>;
  const end = (id: string, burnSide: boolean) => (id === view.mint ? (burnSide ? "Burned" : "Newly minted") : titleOf(id, view));
  return (
    <div className={ex.listWrap}>
      <table className={ex.table}>
        <caption className={styles.listTitle}>Addresses around {symbol}</caption>
        <thead>
          <tr>
            <th scope="col">Address</th>
            <th scope="col">Kind</th>
            <th scope="col">Holds now</th>
            <th scope="col">Share</th>
            <th scope="col">Received</th>
            <th scope="col">Sent</th>
          </tr>
        </thead>
        <tbody>
          {nodes.map((n) => (
            <tr key={n.id} className={selection?.type === "node" && selection.id === n.id ? ex.activeRow : undefined}>
              <td>
                <button type="button" className={ex.textButton} onClick={() => onSelect({ type: "node", id: n.id })}>
                  {titleOf(n.id, view)}
                </button>
              </td>
              <td>{isHub(n) ? "Controlled by a program" : n.rank !== null ? `Largest accounts, no. ${n.rank}` : kindLabel(n.kind)}</td>
              <td className="num">{n.balance !== null ? formatCompact(n.balance, decimals) : "not read"}</td>
              <td className="num">{n.balance !== null ? (shareText(n.balance, supply) ?? "") : ""}</td>
              <td className="num">{formatCompact(n.received, decimals)}</td>
              <td className="num">{formatCompact(n.sent, decimals)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {edges.length > 0 && (
        <table className={ex.table}>
          <caption className={styles.listTitle}>Transfers between them</caption>
          <thead>
            <tr>
              <th scope="col">From</th>
              <th scope="col">To</th>
              <th scope="col">Transfers</th>
              <th scope="col">Amount</th>
              <th scope="col">Last seen</th>
            </tr>
          </thead>
          <tbody>
            {edges.map((e) => (
              <tr key={e.id} className={selection?.type === "edge" && selection.id === e.id ? ex.activeRow : undefined}>
                <td>{end(e.from, false)}</td>
                <td>{end(e.to, true)}</td>
                <td className="num">{e.movements.length}</td>
                <td className="num">
                  {formatCompact(e.assets.get(view.mint)?.amount ?? ZERO, decimals)} {symbol}
                </td>
                <td className="num">
                  <button type="button" className={ex.textButton} onClick={() => onSelect({ type: "edge", id: e.id })} aria-label={`Show transfers from ${end(e.from, false)} to ${end(e.to, true)}`}>
                    {timeAgo(e.last)}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
