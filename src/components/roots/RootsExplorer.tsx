"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { getWatchlist, onStorage, toggleWatch } from "@/lib/client/storage";
import { COMPACT_LAYOUT, DESKTOP_LAYOUT, layoutAfter, NOTHING_LAID, type Laid } from "@/lib/graph/layout";
import { findLookAlikes, sharedEnd, sharedStart } from "@/lib/graph/lookalike";
import { buildGraph, DEFAULT_FILTERS, edgesOf, kindLabel, type Direction, type GEdge, type GNode, type GraphFilters } from "@/lib/graph/model";
import { documentedWallet, projectByMint } from "@/lib/registry/projects";
import { readNote } from "@/lib/solana/coverage";
import { approx, formatCompact, formatUnits, parseUnits, shortAddress, timeAgo, utcStamp } from "@/lib/solana/format";
import { SOL_ASSET, SOL_DECIMALS } from "@/lib/solana/types";
import { Address } from "../Address";
import { IconBack, IconExternal, IconGraph, IconList, IconSearch, IconStar } from "../icons";
import { assetName, assetSymbol, edgeSummary, nameOf, nodeSub, nodeTitle, orbAccount, resemblanceOf, solscanAccount, solscanTx, type Resemblance } from "./naming";
import { TokenPanel } from "../token/TokenPanel";
import { FundingTrace } from "./FundingTrace";
import { RootsCanvas, type Ring, type Selection } from "./RootsCanvas";
import { MAX_EXPANSIONS, useRoots, type Meta, type Slice } from "./useRoots";
import styles from "./RootsExplorer.module.css";

const TIME_RANGES: { key: string; label: string; seconds: number | null }[] = [
  { key: "all", label: "All loaded", seconds: null },
  { key: "24h", label: "24 h", seconds: 86400 },
  { key: "7d", label: "7 d", seconds: 7 * 86400 },
  { key: "30d", label: "30 d", seconds: 30 * 86400 },
];

function useCompact(): boolean {
  return useSyncExternalStore(
    (fn) => {
      const mq = window.matchMedia("(max-width: 760px)");
      mq.addEventListener("change", fn);
      return () => mq.removeEventListener("change", fn);
    },
    () => window.matchMedia("(max-width: 760px)").matches,
    () => false,
  );
}

/** Marks the network can show, in the order the legend lists them. Only those on screen are listed. */
const LEGEND: { mark: string; style: string; label: string; always?: boolean }[] = [
  { mark: "wallet", style: "lWallet", label: "Wallet", always: true },
  { mark: "held", style: "lProgram", label: "Held by a program" },
  { mark: "program", style: "lCode", label: "Program" },
  { mark: "unfunded", style: "lEmpty", label: "Empty today" },
  { mark: "unknown", style: "lUnread", label: "Kind not read" },
  { mark: "twin", style: "lTwin", label: "Look-alike" },
  { mark: "burned", style: "lBurn", label: "Burned" },
  { mark: "minted", style: "lMint", label: "Newly minted" },
  { mark: "unattributed", style: "lSettled", label: "Settled by a program" },
];

const EMPTY_WATCH: string[] = [];
let watchCache = { raw: "", ids: EMPTY_WATCH };
function watchSnapshot(): string[] {
  const ids = getWatchlist().map((w) => w.id);
  const raw = ids.join(",");
  if (raw !== watchCache.raw) watchCache = { raw, ids };
  return watchCache.ids;
}

export function RootsExplorer({ id }: { id: string }) {
  const { state, expand, collapse, loadMore, retry } = useRoots(id);
  const compact = useCompact();
  const [filters, setFilters] = useState<GraphFilters>(DEFAULT_FILTERS);
  const [range, setRange] = useState("all");
  const [minText, setMinText] = useState("");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [view, setView] = useState<"graph" | "list">("graph");
  const [find, setFind] = useState("");
  const [fitKey, setFitKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [guide, setGuide] = useState(false);
  const [moreFilters, setMoreFilters] = useState(false);
  // The last layout. The next one starts from it, so nodes on screen keep their place.
  const [laid, setLaid] = useState<Laid>(NOTHING_LAID);
  const watched = useSyncExternalStore(onStorage, watchSnapshot, () => EMPTY_WATCH);

  const { account, slices } = state;
  const focusSlice: Slice | undefined = slices[0];

  // Addresses anywhere in the loaded data that share both ends with another one. Looked for in
  // everything that was read, not only in what the filters leave on screen.
  const twins = useMemo(() => {
    const seen = new Set<string>([id]);
    for (const slice of slices) {
      seen.add(slice.address);
      for (const tx of slice.txs) {
        seen.add(tx.feePayer);
        for (const m of tx.movements) {
          if (m.from) seen.add(m.from);
          if (m.to) seen.add(m.to);
        }
      }
    }
    return findLookAlikes(seen);
  }, [id, slices]);
  const meta = useMemo<Meta>(() => (twins.size > 0 ? { ...state.meta, twins } : state.meta), [state.meta, twins]);
  const kind = account?.account.kind;
  const hasNetwork = !!account && kind !== "program" && kind !== "token-account";

  // Reset view state when another address is opened.
  const [lastId, setLastId] = useState(id);
  if (lastId !== id) {
    setLastId(id);
    setFilters(DEFAULT_FILTERS);
    setRange("all");
    setMinText("");
    setSelection(null);
    setFind("");
    setNotice(null);
  }

  const newest = useMemo(() => {
    let t = 0;
    for (const s of slices) for (const tx of s.txs) if (tx.blockTime && tx.blockTime > t) t = tx.blockTime;
    return t || null;
  }, [slices]);

  const effective = useMemo<GraphFilters>(() => {
    const r = TIME_RANGES.find((x) => x.key === range);
    const decimals = filters.asset === SOL_ASSET ? SOL_DECIMALS : (meta.tokens[filters.asset]?.decimals ?? null);
    const min = filters.asset !== "all" && decimals !== null && minText.trim() ? parseUnits(minText.trim(), decimals) : null;
    return {
      ...filters,
      // Time ranges count back from the newest loaded transaction, so a quiet wallet still shows something.
      since: r?.seconds && newest ? newest - r.seconds : null,
      minAmount: min && min > BigInt(0) ? min : null,
    };
  }, [filters, range, minText, newest, meta.tokens]);

  const graph = useMemo(
    () =>
      buildGraph({
        focus: id,
        expansions: slices.map((s) => ({ address: s.address, direction: s.direction, txs: s.txs })),
        kinds: meta.kinds,
        filters: effective,
        cap: compact ? { root: 7, branch: 5 } : { root: 12, branch: 8 },
      }),
    [id, slices, meta.kinds, effective, compact],
  );

  // While only the focus is open, its fan is rebalanced as history arrives and the canvas glides
  // nodes to their place. Once another address is opened, nothing already on screen moves again.
  // The layout is kept in state and brought up to date here, while rendering, so it is never a render behind the graph.
  const nextLaid = layoutAfter(laid, graph, compact ? COMPACT_LAYOUT : DESKTOP_LAYOUT, slices.length <= 1);
  if (nextLaid !== laid) setLaid(nextLaid);
  const pos = nextLaid.positions;

  const maxima = useMemo(() => {
    let count = 1;
    let amount = 0;
    for (const e of graph.edges.values()) {
      count = Math.max(count, e.movements.length);
      if (effective.asset !== "all") {
        const t = e.assets.get(effective.asset);
        if (t) amount = Math.max(amount, approx(t.amount, t.decimals));
      }
    }
    return { count, amount };
  }, [graph, effective.asset]);

  const weightOf = useMemo(
    () => (e: GEdge) => {
      if (effective.asset !== "all" && maxima.amount > 0) {
        const t = e.assets.get(effective.asset);
        const v = t ? approx(t.amount, t.decimals) : 0;
        return Math.log1p(v) / Math.log1p(maxima.amount);
      }
      return Math.log1p(e.movements.length) / Math.log1p(maxima.count);
    },
    [effective.asset, maxima],
  );

  const rings = useMemo<Ring[]>(() => {
    const txs = (focusSlice?.txs ?? []).filter((t) => t.blockTime !== null && t.status === "success");
    if (txs.length < 3) return [];
    const times = txs.map((t) => t.blockTime!);
    const lo = Math.min(...times);
    const hi = Math.max(...times);
    // Three equal periods of the loaded history, oldest first: the core and the two bands of the stone.
    const n = 3;
    const counts = Array.from({ length: n }, () => 0);
    for (const t of times) counts[hi === lo ? 0 : Math.min(n - 1, Math.floor(((t - lo) / (hi - lo)) * n))] += 1;
    return counts.map((c) => ({ share: c / txs.length }));
  }, [focusSlice]);

  const describe = useMemo(
    () => (node: GNode) => {
      const title = nodeTitle(node, meta);
      const parent = node.parent;
      const fromNode = parent ? graph.edges.get(`${node.id}>${parent}`) : undefined;
      const toNode = parent ? graph.edges.get(`${parent}>${node.id}`) : undefined;
      return {
        title,
        sub: node.depth === 0 ? "" : nodeSub(node, meta, fromNode, toNode, effective.asset),
        twin: !!resemblanceOf(node.address, meta)?.flagged,
      };
    },
    [graph, meta, effective.asset],
  );
  const describeEdge = useMemo(() => (edge: GEdge) => edgeSummary(edge, meta), [meta]);

  const busy = useMemo(() => new Set(slices.filter((s) => s.status === "loading").map((s) => s.address)), [slices]);

  // A selection that the current filters removed is dropped.
  const validSelection = selection && (selection.type === "node" ? graph.nodes.has(selection.id) : graph.edges.has(selection.id)) ? selection : null;

  const follow = (address: string, direction: Direction) => {
    const ok = expand(address, direction);
    setNotice(ok ? null : `Up to ${MAX_EXPANSIONS} addresses can be opened in one view. Go back a step, or make another address the focus.`);
  };
  const openNode = (nodeId: string) => {
    const node = graph.nodes.get(nodeId);
    if (!node?.address || node.depth === 0 || node.kind === "program") {
      setSelection({ type: "node", id: nodeId });
      return;
    }
    setSelection({ type: "node", id: nodeId });
    follow(node.address, "all");
  };
  const back = () => {
    const last = slices[slices.length - 1];
    if (slices.length > 1 && last) {
      collapse(last.address);
      setNotice(null);
    }
  };
  const reset = () => {
    for (const s of slices.slice(1)) collapse(s.address);
    setFilters(DEFAULT_FILTERS);
    setRange("all");
    setMinText("");
    setSelection(null);
    setFind("");
    setNotice(null);
    setLaid(NOTHING_LAID);
    setFitKey((k) => k + 1);
  };

  const runFind = () => {
    const q = find.trim().toLowerCase();
    if (!q) return;
    for (const node of graph.nodes.values()) {
      const title = nodeTitle(node, meta).toLowerCase();
      if (node.address?.toLowerCase().startsWith(q) || node.address?.toLowerCase() === q || title.includes(q)) {
        setSelection({ type: "node", id: node.id });
        setNotice(null);
        return;
      }
    }
    setNotice(`Nothing in the current view matches "${find.trim()}".`);
  };

  // --- states before there is anything to draw ---------------------------------

  if (state.accountStatus === "error") {
    const e = state.accountError!;
    return (
      <section className={`page ${styles.state}`}>
        <h1 className="t-product">{e.code === "INVALID_INPUT" ? "This is not a Solana address." : "This address could not be loaded."}</h1>
        <p className="t-lead">{e.message}</p>
        <div className={styles.stateActions}>
          {e.code !== "INVALID_INPUT" && (
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Try again
            </button>
          )}
          <Link href="/roots" className="btn btn-quiet">
            Search another address
          </Link>
        </div>
      </section>
    );
  }

  const naming = nameOf(id, meta);
  // What a token calls itself in its own metadata. Shown as that and nothing more: anyone can pick any name.
  const selfNamed = !naming.named && kind === "mint" && meta.tokens[id]?.name ? meta.tokens[id] : null;
  const project = projectByMint(id);
  const doc = documentedWallet(id);
  const isWatched = watched.includes(id);
  const sources = [...graph.nodes.values()].filter((n) => n.depth === 1 && n.side === -1).length;
  const destinations = [...graph.nodes.values()].filter((n) => n.depth === 1 && n.side === 1).length;
  const loadedTx = focusSlice?.txs.length ?? 0;
  const firstLoad = hasNetwork && (!focusSlice || (focusSlice.status === "loading" && loadedTx === 0));

  const focusAlike = resemblanceOf(id, meta);
  const marks = new Set<string>();
  for (const n of graph.nodes.values()) {
    if (n.depth === 0 || n.expanded || n.kind === "more") continue;
    marks.add(n.kind === "pda" || n.kind === "program-account" || n.kind === "token-account" || n.kind === "mint" ? "held" : n.kind);
    if (resemblanceOf(n.address, meta)?.flagged) marks.add("twin");
  }

  const extraFilters = Number(filters.walletsOnly) + Number(filters.transfersOnly) + Number(effective.minAmount !== null);
  const reading = state.accountStatus === "loading" || slices.some((s) => s.status === "loading");
  // A failed page of the opened address. Once part of the history is drawn, or in the list view, the message
  // gets a row of its own above the picture: over the network a root would run through it.
  const failedPage = focusSlice?.status === "error" ? focusSlice : null;
  const failedAbove = failedPage !== null && (failedPage.pages > 0 || view === "list");
  const showTx = hasNetwork && !!focusSlice && focusSlice.txs.length > 0;
  // Every transfer of a token names its mint, but the mint itself rarely sends or receives anything.
  const quietMint = kind === "mint" && !firstLoad && !reading && filters === DEFAULT_FILTERS && range === "all" && !minText.trim() && sources + destinations === 0;
  const showHoldings = !!account?.holdings && account.holdings.length > 0;

  return (
    <div className={styles.explorer}>
      {/* --- where the data comes from, and how to read the picture --- */}
      <div className={`page ${styles.status}`}>
        <p>
          Solana mainnet, finalized transactions only.
          {state.fetchedAt ? <span className="num"> Last read {new Date(state.fetchedAt).toISOString().slice(11, 19)} UTC.</span> : null}
        </p>
        <button type="button" className="btn btn-quiet btn-small" aria-expanded={guide} aria-controls="roots-guide" onClick={() => setGuide((v) => !v)}>
          {guide ? "Close the guide" : "How to read this"}
        </button>
      </div>
      <div id="roots-guide" className={`page ${styles.guide} ${guide ? styles.guideOpen : ""}`} inert={!guide}>
        <div className={styles.guideInner}>
          <dl>
            <div>
              <dt>Left and right</dt>
              <dd>Addresses on the left sent value to the one they are joined to. Addresses on the right received value from it.</dd>
            </div>
            <div>
              <dt>Thickness</dt>
              <dd>A thicker root carried more transfers. With one asset selected, the amount decides.</dd>
            </div>
            <div>
              <dt>Beads</dt>
              <dd>Beads travel in the direction the value went. With reduced motion they are arrowheads.</dd>
            </div>
            <div>
              <dt>Bands</dt>
              <dd>The stone is an address you opened. Its bands are the loaded period in three parts, oldest at the core. A thicker band means more transactions.</dd>
            </div>
          </dl>
        </div>
      </div>

      {/* --- identity --- */}
      <header className={`page ${styles.header}`}>
        <div className={styles.identity}>
          <p className={styles.kindLine}>
            <span className="chip">{account ? kindLabel(account.account.kind) : "Reading address"}</span>
            {doc && <span className="chip chip-in">Documented by {doc.project.name}</span>}
            {project && <span className="chip chip-in">Verified mint</span>}
            {selfNamed?.symbol && <span className="chip">{selfNamed.symbol}</span>}
          </p>
          <h1 className={`t-product ${styles.title}`}>{naming.named ? naming.title : (selfNamed?.name ?? shortAddress(id, 6, 6))}</h1>
          <div className={styles.addressLine}>
            <Address value={id} full />
          </div>
          {naming.source && <p className="t-label">Name source: {naming.source}</p>}
          {selfNamed && <p className={`t-label ${styles.selfNamed}`}>Name source: the token&apos;s own metadata. Anyone can give a token any name, so the mint address is what identifies it.</p>}
          {focusAlike && (
            <p className={styles.alikeLine}>
              {focusAlike.others.length === 1 ? "One address" : `${focusAlike.others.length} addresses`} in the loaded history {focusAlike.others.length === 1 ? "begins and ends" : "begin and end"}{" "}
              with the same characters as this one:{" "}
              {focusAlike.others.map((other, i) => (
                <span key={other}>
                  {i > 0 && ", "}
                  {graph.nodes.has(other) ? (
                    <button type="button" className={styles.textButton} onClick={() => setSelection({ type: "node", id: other })}>
                      <span className="mono">{nameOf(other, meta).title}</span>
                    </button>
                  ) : (
                    <span className="mono">{nameOf(other, meta).title}</span>
                  )}
                </span>
              ))}
              . Compare the full address before you copy either.
            </p>
          )}
        </div>
        <div className={styles.headerSide}>
          <dl className={styles.facts}>
            <div>
              <dt>SOL balance</dt>
              <dd className="num">{account ? formatUnits(account.account.lamports, 9, { maxFraction: 4 }) : "…"}</dd>
            </div>
            <div>
              <dt>Token accounts</dt>
              <dd className="num">{account ? (account.holdings ? account.holdings.length : "n/a") : "…"}</dd>
            </div>
            <div>
              <dt>Loaded history</dt>
              <dd className="num">
                {hasNetwork ? loadedTx : "n/a"}
                {hasNetwork && <small> tx</small>}
              </dd>
            </div>
          </dl>
          <div className={styles.headerActions}>
            <button
              type="button"
              className={`btn btn-line btn-small ${isWatched ? styles.watched : ""}`}
              aria-pressed={isWatched}
              onClick={() => toggleWatch({ id, kind: "address", ...(naming.named ? { label: naming.title } : {}) })}
            >
              <IconStar size={14} filled={isWatched} />
              {isWatched ? "Watching" : "Watch"}
            </button>
            <a className="btn btn-line btn-small" href={solscanAccount(id)} target="_blank" rel="noreferrer">
              Solscan <IconExternal size={13} />
            </a>
            <a className="btn btn-line btn-small" href={orbAccount(id)} target="_blank" rel="noreferrer">
              Orb <IconExternal size={13} />
            </a>
          </div>
        </div>
      </header>

      {account && kind === "token-account" && account.account.tokenAccount && (
        <section className={`page ${styles.redirect}`}>
          <p>
            This is a token account holding {assetSymbol(account.account.tokenAccount.mint, meta)}. Token accounts belong to an owner address, and transfers are shown from the
            owner&apos;s point of view.
          </p>
          <Link className="btn btn-primary" href={`/roots/${account.account.tokenAccount.owner}`}>
            Open the owner {shortAddress(account.account.tokenAccount.owner)}
          </Link>
        </section>
      )}

      {account && kind === "program" && (
        <section className={`page ${styles.redirect}`}>
          <p>
            This address is a program: code that other transactions call. It does not hold funds the way a wallet does, so there is no transfer network to draw. Open a wallet or a
            token mint that used it instead.
          </p>
          <Link className="btn btn-quiet" href="/roots">
            Search another address
          </Link>
        </section>
      )}

      {account && kind === "mint" && <TokenPanel mint={id} />}

      {quietMint && (
        <section className={`page ${styles.redirect}`}>
          <p>
            A mint account does not send or receive tokens itself, so there is no transfer network to draw for it. The transactions below are the latest that used this token. Open one of
            them, or one of the largest accounts, to follow where tokens went.
          </p>
        </section>
      )}

      {hasNetwork && !quietMint && (
        <section className={`page ${styles.network}`} aria-label="Transfer network">
          <div className={styles.frame}>
            {/* --- toolbar --- */}
            <div className={styles.toolbar}>
              <div className={styles.toolGroup}>
                <label className={styles.select}>
                  <span className="visually-hidden">Asset</span>
                  <select value={filters.asset} onChange={(e) => setFilters((f) => ({ ...f, asset: e.target.value }))}>
                    <option value="all">All assets</option>
                    {graph.assets.map((a) => (
                      <option key={a.asset} value={a.asset}>
                        {assetSymbol(a.asset, meta)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className={styles.segmented} role="group" aria-label="Direction">
                  {(["all", "in", "out"] as Direction[]).map((d) => (
                    <button key={d} type="button" aria-pressed={filters.direction === d} onClick={() => setFilters((f) => ({ ...f, direction: d }))}>
                      {d === "all" ? "Both ways" : d === "in" ? "Incoming" : "Outgoing"}
                    </button>
                  ))}
                </div>
                <div className={styles.segmented} role="group" aria-label="Time range">
                  {TIME_RANGES.map((r) => (
                    <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)}>
                      {r.label}
                    </button>
                  ))}
                </div>
                <button type="button" className={styles.toolButton} aria-expanded={moreFilters} aria-controls="roots-more-filters" onClick={() => setMoreFilters((v) => !v)}>
                  More filters
                  {extraFilters > 0 && <span className={`num ${styles.count}`}>{extraFilters}</span>}
                </button>
              </div>
              <div className={styles.toolGroup}>
                <form
                  className={styles.find}
                  onSubmit={(e) => {
                    e.preventDefault();
                    runFind();
                  }}
                >
                  <IconSearch size={14} />
                  <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find in this view" aria-label="Find an address or name in this view" spellCheck={false} />
                </form>
                <button type="button" className={styles.toolButton} onClick={back} disabled={slices.length <= 1}>
                  <IconBack size={14} /> Back
                </button>
                <button type="button" className={styles.toolButton} onClick={reset}>
                  Reset
                </button>
                <div className={styles.segmented} role="group" aria-label="View">
                  <button type="button" aria-pressed={view === "graph"} onClick={() => setView("graph")}>
                    <IconGraph size={14} /> Network
                  </button>
                  <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
                    <IconList size={14} /> List
                  </button>
                </div>
              </div>
            </div>

            <div id="roots-more-filters" className={`${styles.more} ${moreFilters ? styles.moreOpen : ""}`} inert={!moreFilters}>
              <div className={styles.moreInner}>
                <div className={styles.moreRow}>
                  <label className={styles.check}>
                    <input type="checkbox" checked={filters.walletsOnly} onChange={(e) => setFilters((f) => ({ ...f, walletsOnly: e.target.checked }))} />
                    Wallets only
                  </label>
                  <label className={styles.check}>
                    <input type="checkbox" checked={filters.transfersOnly} onChange={(e) => setFilters((f) => ({ ...f, transfersOnly: e.target.checked }))} />
                    Plain transfers only
                  </label>
                  {filters.asset !== "all" ? (
                    <label className={styles.min}>
                      <span>At least</span>
                      <input
                        inputMode="decimal"
                        value={minText}
                        onChange={(e) => setMinText(e.target.value.replace(/[^0-9.,]/g, ""))}
                        placeholder="0"
                        aria-label={`Minimum amount in ${assetSymbol(filters.asset, meta)}`}
                      />
                      <span>{assetSymbol(filters.asset, meta)}</span>
                    </label>
                  ) : (
                    <span className="t-label">Choose one asset to set a minimum amount.</span>
                  )}
                </div>
              </div>
            </div>

            <p className={styles.notice} role="status">
              {notice}
            </p>

            {failedPage && failedAbove && (
              <div className={styles.failed} role="alert">
                <p>
                  {failedPage.pages > 0 && <strong>Older activity was not loaded. </strong>}
                  {failedPage.error?.message}
                </p>
                <button type="button" className="btn btn-primary btn-small" onClick={() => retry(id)}>
                  Try again
                </button>
              </div>
            )}

            <div className={styles.stage}>
              <div className={styles.canvasWrap}>
                {reading && <span className={styles.sweep} aria-hidden="true" />}
                {view === "graph" ? (
                  <>
                    <RootsCanvas
                      graph={graph}
                      positions={pos}
                      layout={compact ? COMPACT_LAYOUT : DESKTOP_LAYOUT}
                      describe={describe}
                      describeEdge={describeEdge}
                      selection={validSelection}
                      onSelect={setSelection}
                      onOpen={openNode}
                      busy={busy}
                      weightOf={weightOf}
                      rings={rings}
                      fitKey={fitKey}
                      label={`Transfer network of ${naming.title}: ${sources} sources on the left, ${destinations} destinations on the right. Use the list view for the same information as a table.`}
                    />
                    <div className={styles.sides} aria-hidden="true">
                      <span>Sent value here</span>
                      <span>Received value from here</span>
                    </div>
                    {firstLoad && (
                      <p className={styles.reading} role="status">
                        Reading finalized transactions from Solana
                      </p>
                    )}
                    {!firstLoad && graph.nodes.size === 1 && focusSlice?.status !== "error" && (
                      <div className={styles.empty}>
                        <p>{loadedTx === 0 ? "No transactions were found for this address." : "No transfers match these filters."}</p>
                        {loadedTx > 0 && (
                          <button type="button" className="btn btn-quiet btn-small" onClick={reset}>
                            Clear filters
                          </button>
                        )}
                      </div>
                    )}
                    {failedPage && !failedAbove && (
                      <div className={styles.empty} role="alert">
                        <p>{failedPage.error?.message}</p>
                        <button type="button" className="btn btn-primary btn-small" onClick={() => retry(id)}>
                          Try again
                        </button>
                      </div>
                    )}
                    <ul className={styles.legend} aria-label="Legend">
                      {LEGEND.filter((entry) => entry.always || marks.has(entry.mark)).map((entry) => (
                        <li key={entry.mark}>
                          <i className={styles[entry.style]} /> {entry.label}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <ConnectionList graph={graph} meta={meta} selection={validSelection} onSelect={setSelection} />
                )}
              </div>

              <aside className={styles.panel} aria-label="Details">
                {validSelection?.type === "node" ? (
                  <NodePanel
                    node={graph.nodes.get(validSelection.id)!}
                    graph={graph}
                    meta={meta}
                    slice={slices.find((s) => s.address === validSelection.id)}
                    onFollow={follow}
                    onCollapse={collapse}
                    onLoadMore={loadMore}
                    onRetry={retry}
                    onSelect={setSelection}
                    onClose={() => setSelection(null)}
                  />
                ) : validSelection?.type === "edge" ? (
                  <EdgePanel key={validSelection.id} edge={graph.edges.get(validSelection.id)!} graph={graph} meta={meta} onClose={() => setSelection(null)} />
                ) : (
                  <Overview
                    graph={graph}
                    meta={meta}
                    slice={focusSlice}
                    sources={sources}
                    destinations={destinations}
                    keyed={state.keyedProvider}
                    onLoadMore={() => loadMore(id)}
                    onAsset={(asset) => setFilters((f) => ({ ...f, asset }))}
                  />
                )}
              </aside>
            </div>

            <p className={styles.caution}>
              A line means finalized transfers were observed between two addresses. It does not show who controls an address, and two connected addresses are not evidence of
              common ownership.
            </p>
          </div>
        </section>
      )}

      {account && kind === "wallet" && (
        <div className="page">
          <FundingTrace key={id} address={id} />
        </div>
      )}

      {(showTx || showHoldings) && (
        <div className={`page ${styles.ledgers}`}>
          {showTx && <Transactions slice={focusSlice!} meta={meta} focus={id} />}
          {showHoldings && <Holdings state={state} />}
        </div>
      )}
    </div>
  );
}

// --- overview panel ------------------------------------------------------------

function Overview({
  graph,
  meta,
  slice,
  sources,
  destinations,
  keyed,
  onLoadMore,
  onAsset,
}: {
  graph: ReturnType<typeof buildGraph>;
  meta: Meta;
  slice: Slice | undefined;
  sources: number;
  destinations: number;
  keyed: boolean;
  onLoadMore: () => void;
  onAsset: (asset: string) => void;
}) {
  const cov = slice?.coverage;
  return (
    <div className={styles.panelBody}>
      <h2 className={styles.panelTitle}>Overview</h2>
      <dl className={styles.stats}>
        <div>
          <dt>Sources</dt>
          <dd className="num">{sources}</dd>
        </div>
        <div>
          <dt>Destinations</dt>
          <dd className="num">{destinations}</dd>
        </div>
        <div>
          <dt>Transactions</dt>
          <dd className="num">{graph.stats.transactions}</dd>
        </div>
        <div>
          <dt>Failed, not counted</dt>
          <dd className="num">{graph.stats.failed}</dd>
        </div>
      </dl>

      <div className={styles.block}>
        <h3>Period loaded</h3>
        <p className="num">{graph.span.first ? `${utcStamp(graph.span.first)} to ${utcStamp(graph.span.last)}` : "Nothing loaded yet"}</p>
        {slice?.cursor ? (
          <button type="button" className="btn btn-quiet btn-small" onClick={onLoadMore} disabled={slice.status === "loading"}>
            {slice.status === "loading" ? "Loading older activity" : "Load older activity"}
          </button>
        ) : (
          slice?.status === "ready" && <p className="t-label">This is the full history of the addresses read.</p>
        )}
      </div>

      {graph.assets.length > 0 && (
        <div className={styles.block}>
          <h3>Assets moved</h3>
          <ul className={styles.assetList}>
            {graph.assets.slice(0, 6).map((a) => (
              <li key={a.asset}>
                <button type="button" onClick={() => onAsset(a.asset)} title={`Show only ${assetSymbol(a.asset, meta)}`}>
                  <span>{assetSymbol(a.asset, meta)}</span>
                  <span className="t-label">{assetName(a.asset, meta)}</span>
                  <span className="num">{a.count}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={styles.block}>
        <h3>What was read</h3>
        <ul className={styles.notes}>
          <li>Finalized transactions on Solana mainnet, read through {keyed ? "a keyed RPC provider" : "public RPC endpoints, which are slow and rate limited"}.</li>
          {cov && readNote(cov) && <li>{readNote(cov)}</li>}
          {cov && cov.unavailable > 0 && <li>{cov.unavailable} transactions could not be loaded from the provider and are not shown.</li>}
        </ul>
      </div>
      <p className="t-label">Select an address or a line for its transfers. Double-click an address to follow it further.</p>
    </div>
  );
}

// --- node panel ----------------------------------------------------------------

function AssetTotals({ edge, meta, tone }: { edge: GEdge | undefined; meta: Meta; tone: "pos" | "neg" }) {
  if (!edge) return <p className="t-label">None in the loaded history.</p>;
  return (
    <ul className={styles.totals}>
      {[...edge.assets.entries()].map(([asset, t]) => (
        <li key={asset}>
          <span className={`num ${styles[tone]}`}>{formatCompact(t.amount, t.decimals)}</span>
          <span>{assetSymbol(asset, meta)}</span>
          <span className="t-label num">
            {t.count} {t.count === 1 ? "transfer" : "transfers"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function NodePanel({
  node,
  graph,
  meta,
  slice,
  onFollow,
  onCollapse,
  onLoadMore,
  onRetry,
  onSelect,
  onClose,
}: {
  node: GNode;
  graph: ReturnType<typeof buildGraph>;
  meta: Meta;
  slice: Slice | undefined;
  onFollow: (address: string, direction: Direction) => void;
  onCollapse: (address: string) => void;
  onLoadMore: (address: string) => void;
  onRetry: (address: string) => void;
  onSelect: (s: Selection | null) => void;
  onClose: () => void;
}) {
  const title = nodeTitle(node, meta);
  const naming = node.address ? nameOf(node.address, meta) : null;
  const parent = node.parent ? graph.nodes.get(node.parent) : null;
  const parentTitle = parent ? nodeTitle(parent, meta) : "";
  const fromNode = parent ? graph.edges.get(`${node.id}>${parent.id}`) : undefined;
  const toNode = parent ? graph.edges.get(`${parent.id}>${node.id}`) : undefined;
  const { incoming, outgoing } = edgesOf(graph, node.id);
  // Connections of this address other than the one it was reached by.
  const beyond = [...incoming, ...outgoing].filter((e) => e.from !== parent?.id && e.to !== parent?.id).length;
  const programControlled = node.kind === "pda" || node.kind === "program-account";
  const alike = resemblanceOf(node.address, meta);

  if (node.kind === "more") {
    return (
      <div className={styles.panelBody}>
        <PanelHead title={`${node.hidden?.length ?? 0} more counterparties`} onClose={onClose} />
        <p className="t-support">The network shows the addresses with the most transfers. These had fewer. Open one to make it the focus.</p>
        <ul className={`rows ${styles.moreList}`}>
          {(node.hidden ?? []).slice(0, 60).map((h) => (
            <li key={h.id}>
              {h.address ? (
                <Link href={`/roots/${h.address}`}>
                  <span>{nodeTitle(h, meta)}</span>
                  <span className="t-label num">{h.txCount} tx</span>
                </Link>
              ) : (
                <span>
                  <span>{nodeTitle(h, meta)}</span>
                  <span className="t-label num">{h.txCount} tx</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className={styles.panelBody}>
      <PanelHead title={title} onClose={onClose} />
      <p className={styles.kindLine}>
        <span className={`chip ${node.kind === "burned" ? "chip-burn" : programControlled || node.kind === "program" ? "chip-held" : ""}`}>{kindLabel(node.kind)}</span>
      </p>
      {node.address && (
        <div className={styles.block}>
          <Address value={node.address} full />
          {naming?.source && <p className="t-label">Name source: {naming.source}</p>}
        </div>
      )}
      {alike && node.address && <LookAlike address={node.address} alike={alike} graph={graph} meta={meta} onSelect={onSelect} />}
      {node.kind === "burned" && (
        <p className="t-support">Tokens removed from supply by a burn instruction. This is not an address and nothing can be sent on from here.</p>
      )}
      {node.kind === "minted" && <p className="t-support">Tokens created by a mint instruction. They did not come from another holder.</p>}
      {node.kind === "unattributed" && (
        <p className="t-support">
          A program changed SOL balances directly, without a transfer instruction. The amount is known from the balance change. The other side is not established by the record, so
          Agate does not name one.
        </p>
      )}
      {programControlled && (
        <p className="t-support">
          {node.kind === "pda"
            ? "This address has no private key. Only a program can move what it holds."
            : "This account is owned by a program, for example a pool or a vault. Its other transfers involve many unrelated wallets."}
        </p>
      )}

      {parent && (
        <>
          <div className={styles.block}>
            <h3>
              Sent to {parentTitle}
            </h3>
            <AssetTotals edge={fromNode} meta={meta} tone="pos" />
            {fromNode && (
              <button type="button" className={styles.textButton} onClick={() => onSelect({ type: "edge", id: fromNode.id })}>
                Show these transfers
              </button>
            )}
          </div>
          <div className={styles.block}>
            <h3>
              Received from {parentTitle}
            </h3>
            <AssetTotals edge={toNode} meta={meta} tone="neg" />
            {toNode && (
              <button type="button" className={styles.textButton} onClick={() => onSelect({ type: "edge", id: toNode.id })}>
                Show these transfers
              </button>
            )}
          </div>
        </>
      )}

      {!parent && (
        <div className={styles.block}>
          <h3>In this view</h3>
          <p className="t-support num">
            {incoming.length} incoming and {outgoing.length} outgoing connections.
          </p>
        </div>
      )}

      {node.address && node.depth > 0 && node.kind !== "program" && (
        <div className={styles.actions}>
          {slice ? (
            <>
              {slice.status === "loading" && <p className="t-label">Reading this address</p>}
              {slice.status === "error" && (
                <>
                  <p className={styles.errorText}>{slice.error?.message}</p>
                  <button type="button" className="btn btn-line btn-small" onClick={() => onRetry(slice.address)}>
                    Try again
                  </button>
                </>
              )}
              {slice.status === "ready" && (
                <p className="t-label num">
                  {slice.txs.length} transactions read{slice.direction !== "all" ? `, ${slice.direction === "in" ? "incoming" : "outgoing"} only` : ""}.
                  {beyond === 0 ? " None of them adds a connection to this view." : ""}
                </p>
              )}
              {slice.status === "ready" && slice.cursor && (
                <button type="button" className="btn btn-line btn-small" onClick={() => onLoadMore(slice.address)}>
                  Load older activity
                </button>
              )}
              {slice.direction !== "all" && (
                <button type="button" className="btn btn-line btn-small" onClick={() => onFollow(slice.address, "all")}>
                  Show both directions
                </button>
              )}
              <button type="button" className="btn btn-line btn-small" onClick={() => onCollapse(slice.address)}>
                Fold back
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-primary btn-small" onClick={() => onFollow(node.address!, "out")}>
                Follow outgoing transfers
              </button>
              <button type="button" className="btn btn-line btn-small" onClick={() => onFollow(node.address!, "in")}>
                View incoming transfers
              </button>
            </>
          )}
          <Link className="btn btn-line btn-small" href={`/roots/${node.address}`}>
            Make this the focus
          </Link>
        </div>
      )}

      {node.address && (
        <p className={styles.external}>
          <a className="link" href={solscanAccount(node.address)} target="_blank" rel="noreferrer">
            Solscan
          </a>
          <a className="link" href={orbAccount(node.address)} target="_blank" rel="noreferrer">
            Orb
          </a>
        </p>
      )}
    </div>
  );
}

/** An address written out with the characters it shares with its look-alike set back, so the difference stands out. */
function Compared({ value, head, tail }: { value: string; head: number; tail: number }) {
  return (
    <span className={`mono ${styles.compared}`}>
      <span>{value.slice(0, head)}</span>
      <b>{value.slice(head, value.length - tail)}</b>
      <span>{value.slice(value.length - tail)}</span>
    </span>
  );
}

function LookAlike({
  address,
  alike,
  graph,
  meta,
  onSelect,
}: {
  address: string;
  alike: Resemblance;
  graph: ReturnType<typeof buildGraph>;
  meta: Meta;
  onSelect: (s: Selection | null) => void;
}) {
  return (
    <div className={styles.alike}>
      <h3>{alike.flagged ? "Look-alike address" : alike.others.length === 1 ? "Another address resembles this one" : "Other addresses resemble this one"}</h3>
      {alike.others.map((other) => {
        const head = sharedStart(address, other);
        const tail = sharedEnd(address, other);
        const otherTitle = nameOf(other, meta).title;
        return (
          <div key={other} className={styles.alikePair}>
            <p>
              The first {head} and the last {tail} characters are the same as those of {otherTitle}. Everything between them differs.
            </p>
            <dl>
              <div>
                <dt>This address</dt>
                <dd>
                  <Compared value={address} head={head} tail={tail} />
                </dd>
              </div>
              <div>
                <dt>{otherTitle}</dt>
                <dd>
                  <Compared value={other} head={head} tail={tail} />
                </dd>
              </div>
            </dl>
            {graph.nodes.has(other) && (
              <button type="button" className={styles.textButton} onClick={() => onSelect({ type: "node", id: other })}>
                Show {otherTitle}
              </button>
            )}
          </div>
        );
      })}
      <p className="t-label">
        Addresses made to resemble another one are used in address poisoning: a small transfer puts the imitation into a wallet&apos;s history, where it can be copied by mistake.
        Agate shows that the characters match. It does not know who created or controls either address.
      </p>
    </div>
  );
}

function PanelHead({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className={styles.panelHead}>
      <h2 className={styles.panelTitle}>{title}</h2>
      <button type="button" className={styles.textButton} onClick={onClose}>
        Close
      </button>
    </div>
  );
}

// --- edge panel ------------------------------------------------------------------

function EdgePanel({ edge, graph, meta, onClose }: { edge: GEdge; graph: ReturnType<typeof buildGraph>; meta: Meta; onClose: () => void }) {
  const from = graph.nodes.get(edge.from);
  const to = graph.nodes.get(edge.to);
  const [shown, setShown] = useState(12);
  const rows = useMemo(() => [...edge.movements].sort((a, b) => b.slot - a.slot), [edge]);
  return (
    <div className={styles.panelBody}>
      <PanelHead title="Connection" onClose={onClose} />
      <dl className={styles.pair}>
        <div>
          <dt>Source</dt>
          <dd>
            {from ? nodeTitle(from, meta) : "Unknown"}
            {from?.address && <Address value={from.address} />}
          </dd>
        </div>
        <div>
          <dt>Destination</dt>
          <dd>
            {to ? nodeTitle(to, meta) : "Unknown"}
            {to?.address && <Address value={to.address} />}
          </dd>
        </div>
        <div>
          <dt>Observed</dt>
          <dd className="num">
            {edge.txs.size} {edge.txs.size === 1 ? "transaction" : "transactions"}, {utcStamp(edge.first)}
            {edge.last !== edge.first ? ` to ${utcStamp(edge.last)}` : ""}
          </dd>
        </div>
      </dl>
      <div className={styles.block}>
        <h3>Totals</h3>
        <AssetTotals edge={edge} meta={meta} tone="neg" />
      </div>
      <div className={styles.block}>
        <h3>Transfers</h3>
        <ul className={`rows ${styles.movements}`}>
          {rows.slice(0, shown).map((m, i) => (
            <li key={`${m.sig}${m.ix}${i}`}>
              <div className={styles.movementTop}>
                <span className="num">
                  {formatUnits(m.amount, m.decimals, { maxFraction: 6 })} {assetSymbol(m.asset, meta)}
                </span>
                <time className="t-label num" dateTime={m.blockTime ? new Date(m.blockTime * 1000).toISOString() : undefined} title={utcStamp(m.blockTime)}>
                  {timeAgo(m.blockTime)}
                </time>
              </div>
              <div className={styles.movementMeta}>
                <span className="chip">{m.basis === "instruction" ? (m.kind === "burn" ? "Burn instruction" : m.kind === "mint" ? "Mint instruction" : "Transfer instruction") : "Balance change"}</span>
                <span className="t-label">{meta.labels[m.program]?.name ?? shortAddress(m.program)}</span>
                <Link className="link mono" href={`/tx/${m.sig}`}>
                  {shortAddress(m.sig, 5, 5)}
                </Link>
                <a href={solscanTx(m.sig)} target="_blank" rel="noreferrer" aria-label="Open this transaction on Solscan" className={styles.iconLink}>
                  <IconExternal size={13} />
                </a>
              </div>
            </li>
          ))}
        </ul>
        {rows.length > shown && (
          <button type="button" className="btn btn-quiet btn-small" onClick={() => setShown((n) => n + 24)}>
            Show more ({rows.length - shown} left)
          </button>
        )}
      </div>
      <p className="t-label">All transfers listed here are from finalized, successful transactions.</p>
    </div>
  );
}

// --- list alternative ------------------------------------------------------------

function ConnectionList({
  graph,
  meta,
  selection,
  onSelect,
}: {
  graph: ReturnType<typeof buildGraph>;
  meta: Meta;
  selection: Selection | null;
  onSelect: (s: Selection | null) => void;
}) {
  const rows = useMemo(() => [...graph.edges.values()].sort((a, b) => (b.last ?? 0) - (a.last ?? 0)), [graph]);
  if (rows.length === 0) return <div className={styles.listEmpty}>No connections to list.</div>;
  return (
    <div className={styles.listWrap}>
      <table className={styles.table}>
        <caption className="visually-hidden">Observed connections in the current view</caption>
        <thead>
          <tr>
            <th scope="col">From</th>
            <th scope="col">To</th>
            <th scope="col">Transfers</th>
            <th scope="col">Assets</th>
            <th scope="col">Last seen</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const from = graph.nodes.get(e.from);
            const to = graph.nodes.get(e.to);
            const active = selection?.type === "edge" && selection.id === e.id;
            return (
              <tr key={e.id} className={active ? styles.activeRow : undefined}>
                <td>{from ? nodeTitle(from, meta) : ""}</td>
                <td>{to ? nodeTitle(to, meta) : ""}</td>
                <td className="num">{e.movements.length}</td>
                <td className="num">
                  {[...e.assets.entries()]
                    .slice(0, 2)
                    .map(([asset, t]) => `${formatCompact(t.amount, t.decimals)} ${assetSymbol(asset, meta)}`)
                    .join(", ")}
                  {e.assets.size > 2 ? ` +${e.assets.size - 2}` : ""}
                </td>
                <td className="num">
                  <button type="button" className={styles.textButton} onClick={() => onSelect({ type: "edge", id: e.id })} aria-label={`Show transfers from ${from ? nodeTitle(from, meta) : ""} to ${to ? nodeTitle(to, meta) : ""}`}>
                    {timeAgo(e.last)}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// --- transactions and holdings ---------------------------------------------------

const CATEGORY: Record<string, string> = {
  transfer: "Transfer",
  swap: "Swap",
  dex: "Exchange program",
  burn: "Burn",
  mint: "Mint",
  lock: "Lock program",
  stake: "Staking",
  account: "Account setup",
  program: "Program call",
};

function Transactions({ slice, meta, focus }: { slice: Slice; meta: Meta; focus: string }) {
  const [shown, setShown] = useState(15);
  return (
    <section className={styles.section} aria-labelledby="tx-heading">
      <h2 id="tx-heading" className={styles.sectionTitle}>
        Transactions
      </h2>
      <p className="t-support">Newest first. The change is what this address held after the transaction compared with before, network fee included when it paid it.</p>
      <ul className={`rows ${styles.txList}`}>
        {slice.txs.slice(0, shown).map((tx) => {
          const net = Object.entries(tx.net);
          return (
            <li key={tx.sig}>
              <Link href={`/tx/${tx.sig}`} className={styles.txRow}>
                <span className={styles.txKind}>
                  <span className={`chip ${tx.status === "failed" || tx.category === "burn" ? "chip-burn" : ""}`}>{tx.status === "failed" ? "Failed" : CATEGORY[tx.category]}</span>
                  {tx.feePayer !== focus && <span className="t-label">fee paid by {nameOf(tx.feePayer, meta).title}</span>}
                </span>
                <span className={styles.txNet}>
                  {net.length === 0 && <span className="t-label">No balance change</span>}
                  {net.slice(0, 3).map(([asset, v]) => {
                    const decimals = asset === SOL_ASSET ? SOL_DECIMALS : (meta.tokens[asset]?.decimals ?? 0);
                    const positive = !v.startsWith("-");
                    return (
                      <span key={asset} className={`num ${positive ? styles.pos : styles.neg}`}>
                        {formatUnits(v, decimals, { maxFraction: 4, sign: true })} {assetSymbol(asset, meta)}
                      </span>
                    );
                  })}
                </span>
                <time className={`t-label num ${styles.txTime}`} dateTime={tx.blockTime ? new Date(tx.blockTime * 1000).toISOString() : undefined} title={utcStamp(tx.blockTime)}>
                  {timeAgo(tx.blockTime)}
                </time>
                <span className={`mono t-label ${styles.txSig}`}>{shortAddress(tx.sig, 4, 4)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {slice.txs.length > shown && (
        <button type="button" className="btn btn-quiet btn-small" onClick={() => setShown((n) => n + 30)}>
          Show more
        </button>
      )}
    </section>
  );
}

function Holdings({ state }: { state: ReturnType<typeof useRoots>["state"] }) {
  const { account, meta } = state;
  const [all, setAll] = useState(false);
  if (!account?.holdings) return null;
  const nonZero = account.holdings.filter((h) => h.amount !== "0");
  const rows = all ? account.holdings : nonZero.slice(0, 12);
  return (
    <section className={styles.section} aria-labelledby="holdings-heading">
      <h2 id="holdings-heading" className={styles.sectionTitle}>
        Token balances
      </h2>
      <p className="t-support num">
        {nonZero.length} with a balance, {account.holdings.length - nonZero.length} empty token accounts. Amounts only, no prices.
      </p>
      {rows.length > 0 && (
        <ul className={`rows ${styles.holdings}`}>
          {rows.map((h) => (
            <li key={h.account}>
              <Link href={`/roots/${h.mint}`}>
                <span className={styles.holdingName}>
                  <span>{assetSymbol(h.mint, meta)}</span>
                  <span className="t-label">{assetName(h.mint, meta)}</span>
                </span>
                <span className="num">{formatUnits(h.amount, h.decimals, { maxFraction: 4 })}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!all && account.holdings.length > rows.length && (
        <button type="button" className="btn btn-quiet btn-small" onClick={() => setAll(true)}>
          Show all {account.holdings.length} token accounts
        </button>
      )}
    </section>
  );
}
