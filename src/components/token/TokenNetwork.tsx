"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import sheet from "@/components/Sheet.module.css";
import { seedOf, stoneShape } from "@/lib/agate/shape";
import { useOpen } from "@/lib/client/look";
import { useCompact, useReducedMotion } from "@/lib/client/media";
import type { GEdge } from "@/lib/graph/model";
import { rootsHref } from "@/lib/look";
import { formatCompact, utcStamp } from "@/lib/solana/format";
import type { ActivityTx } from "@/lib/solana/fetch";
import type { AccountKind, MintInfo } from "@/lib/solana/types";
import { accountsToRead, BALANCE_ACCOUNTS_MAX } from "@/lib/token/balances";
import { concentration, ownersDrawn } from "@/lib/token/holders";
import { layoutToken, TOKEN_COMPACT, TOKEN_DESKTOP } from "@/lib/token/layout";
import { buildTokenNetwork, tradeOf, transferSteps, type ListedOwner, type TokenNode } from "@/lib/token/network";
import { IconGraph, IconList, IconPause, IconPlay, IconSearch, IconStepBack, IconStepForward } from "../icons";
import { assetSymbol } from "../roots/naming";
import { EdgePanel, type End } from "../roots/panels";
import type { Arrived, Meta, Slice } from "../roots/useRoots";
import ex from "../roots/RootsExplorer.module.css";
import { HolderCheck } from "./HolderCheck";
import { PressureTest } from "./PressureTest";
import { TokenCanvas, type ReplayState, type SupplySplit, type TokenSelection } from "./TokenCanvas";
import { HoldersPanel, TokenList, TokenNodePanel, TokenOverview, type Signs } from "./TokenPanels";
import { TokenPrice } from "./TokenPrice";
import { TokenSections } from "./TokenSections";
import { LAUNCH_SECTION_ID } from "./TokenLaunch";
import { useHolderCheck } from "./useHolderCheck";
import { useLaunch } from "./useLaunch";
import { useToken } from "./useToken";
import { labelOf, titleOf, type TokenView } from "./view";
import { useTokenBalances } from "./useTokenBalances";
import tokenStyles from "./Token.module.css";
import styles from "./TokenNetwork.module.css";

/** Addresses drawn besides program accounts and the largest owners. More than this stops reading as a picture. */
const CAP = { desktop: 64, compact: 28 };

const LEGEND = [
  ["buy", "lBuy", "Bought"],
  ["sell", "lSell", "Sold"],
  ["burn", "lBurn", "Burned"],
  ["held", "lHeld", "Pool or program"],
  ["holds", "lHolds", "Still holds"],
  ["none", "lNone", "Holds none"],
  ["unread", "lUnread", "Balance not read"],
] as const;

const NO_TXS: ActivityTx[] = [];
const NO_BALANCES: Record<string, bigint> = {};
const ZERO = BigInt(0);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Props {
  mint: string;
  /** The mint as the account request already read it: supply and decimals are known before the token request answers. */
  mintInfo: MintInfo | undefined;
  /** The loaded activity of the mint. */
  slice: Slice | undefined;
  meta: Meta;
  /** What came in while the page was open. */
  arrived: Arrived;
  /** Called with true while a replay runs or stands still in the middle: new transactions wait until it is over. */
  onHold: (held: boolean) => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

/**
 * A token as a network: the token in the middle, around it the accounts programs control,
 * the owners of the largest accounts and every address that moved it in the loaded transactions.
 */
export function TokenNetwork({ mint, mintInfo, slice, arrived, onHold, meta, onLoadMore, onRetry }: Props) {
  const openPage = useOpen();
  const compact = useCompact();
  const reduced = useReducedMotion();
  const { token, error: tokenError, retry: retryToken } = useToken(mint);
  const [selection, setSelection] = useState<TokenSelection | null>(null);
  const [view, setView] = useState<"graph" | "list">("graph");
  const [find, setFind] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [replay, setReplay] = useState<ReplayState>({ rev: 0, at: null, playing: false });

  // Names and kinds from both readings: the loaded activity and the largest accounts.
  const names = useMemo<Meta>(() => {
    if (!token) return meta;
    const kinds: Record<string, AccountKind | undefined> = { ...meta.kinds };
    const ownerPrograms = { ...meta.ownerPrograms };
    for (const [address, o] of Object.entries(token.holders?.owners ?? {})) {
      kinds[address] = o.kind;
      ownerPrograms[address] = o.ownerProgram;
    }
    return { ...meta, kinds, ownerPrograms, labels: { ...meta.labels, ...token.labels } };
  }, [meta, token]);

  const supply = useMemo(() => {
    const raw = token?.mint.supply ?? mintInfo?.supply;
    return raw === undefined ? null : BigInt(raw);
  }, [token, mintInfo]);
  const decimals = token?.mint.decimals ?? mintInfo?.decimals ?? meta.tokens[mint]?.decimals ?? 0;
  const symbol = assetSymbol(mint, names);

  const conc = useMemo(() => (token?.holders ? concentration(token.holders.holders, BigInt(token.mint.supply), token.holders.owners) : null), [token]);
  const txs = slice?.txs ?? NO_TXS;
  const cap = compact ? CAP.compact : CAP.desktop;
  const others = useMemo(() => {
    const traded = buildTokenNetwork({ mint, txs, kinds: names.kinds, holders: null, balances: NO_BALANCES, cap });
    // A program account takes twice the room: it has a part of the stone to itself.
    return [...traded.nodes.values()].reduce((sum, n) => sum + (n.tier === "hub" ? 2 : 1), 0);
  }, [mint, txs, names.kinds, cap]);
  const owners = ownersDrawn(others, compact);
  const listed = useMemo<ListedOwner[] | null>(
    () => (conc ? conc.groups.slice(0, owners).map((g) => ({ owner: g.owner, accounts: g.accounts, amount: g.amount, programHeld: g.programHeld })) : null),
    [conc, owners],
  );
  const split = useMemo<SupplySplit | null>(() => {
    if (!conc || supply === null || supply === ZERO) return null;
    const part = (amount: bigint) => Number((amount * BigInt(1_000_000)) / supply) / 1_000_000;
    const held = conc.groups.filter((g) => g.programHeld).reduce((s, g) => s + g.amount, ZERO);
    return { programHeld: part(held), wallets: part(conc.listed - held) };
  }, [conc, supply]);

  // Built once to learn which token accounts are in the picture, then again with what they hold.
  const base = useMemo(() => buildTokenNetwork({ mint, txs, kinds: names.kinds, holders: listed, balances: NO_BALANCES, cap }), [mint, txs, names.kinds, listed, cap]);
  const wanted = useMemo(() => accountsToRead(base, txs, BALANCE_ACCOUNTS_MAX), [base, txs]);
  const { balances } = useTokenBalances(mint, wanted);
  // The creation block is read once the picture has its first transfers, so the two do not compete for the provider.
  const launch = useLaunch(mint, (slice?.pages ?? 0) > 0);
  const holderCheck = useHolderCheck(conc, launch);
  const signs = useMemo<Signs>(() => new Map(holderCheck.check?.wallets.map((w) => [w.address, w.signs])), [holderCheck.check]);
  const net = useMemo(
    () => (Object.keys(balances).length === 0 ? base : buildTokenNetwork({ mint, txs, kinds: names.kinds, holders: listed, balances, cap })),
    [base, balances, mint, txs, names.kinds, listed, cap],
  );

  const shape = useMemo(() => stoneShape(seedOf(mint)), [mint]);
  const options = compact ? TOKEN_COMPACT : TOKEN_DESKTOP;
  const positions = useMemo(() => layoutToken(net, shape, options, supply), [net, shape, options, supply]);
  const steps = useMemo(() => transferSteps(net), [net]);
  const tokenView = useMemo<TokenView>(() => ({ mint, symbol, decimals, supply, net, meta: names }), [mint, symbol, decimals, supply, net, names]);

  // More history changes what there is to replay, so a running replay ends.
  const [stepCount, setStepCount] = useState(steps.length);
  if (stepCount !== steps.length) {
    setStepCount(steps.length);
    if (replay.at !== null) setReplay((r) => ({ rev: r.rev + 1, at: null, playing: false }));
  }

  // A replay runs over a fixed list, so what is new waits until all transfers are shown again.
  const replaying = replay.at !== null;
  useEffect(() => {
    onHold(replaying);
    return () => onHold(false);
  }, [replaying, onHold]);

  const describe = useMemo(
    () => (n: TokenNode) => labelOf(n, tokenView),
    [tokenView],
  );
  const describeEdge = useMemo(
    () => (e: GEdge) => {
      const total = e.assets.get(mint);
      const amount = `${formatCompact(total?.amount ?? ZERO, decimals)} ${symbol}`;
      const count = e.movements.length;
      if (e.to === mint) return `${amount} burned`;
      if (e.from === mint) return `${amount} newly minted`;
      return `${amount} in ${count} ${count === 1 ? "transfer" : "transfers"}`;
    },
    [mint, decimals, symbol],
  );
  const endOf = (id: string, receiving: boolean): End => (id === mint ? { title: receiving ? `Burned ${symbol}` : `Newly minted ${symbol}`, address: null } : { title: titleOf(id, tokenView), address: id });

  const validSelection = selection && (selection.type === "node" ? net.nodes.has(selection.id) : net.edges.has(selection.id)) ? selection : null;
  const selectedEdge = validSelection?.type === "edge" ? net.edges.get(validSelection.id) : undefined;
  const selectedNode = validSelection?.type === "node" ? net.nodes.get(validSelection.id) : undefined;

  // A new subject starts at its top, whatever the panel showed before.
  const panelRef = useRef<HTMLElement>(null);
  const subject = validSelection ? `${validSelection.type}:${validSelection.id}` : "";
  const toLaunch = useRef(false);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const target = toLaunch.current ? document.getElementById(LAUNCH_SECTION_ID) : null;
    toLaunch.current = false;
    if (!target) panel.scrollTo({ top: 0 });
    // Beside the picture the panel scrolls by itself. Below it, on a narrow screen, the page does.
    else if (panel.scrollHeight > panel.clientHeight + 1) panel.scrollTop += target.getBoundingClientRect().top - panel.getBoundingClientRect().top - 12;
    else target.scrollIntoView({ block: "start" });
  }, [subject]);
  const openLaunch = () => {
    toLaunch.current = true;
    setSelection({ type: "node", id: mint });
  };

  const openHolders = () => {
    setSelection({ type: "node", id: mint });
    panelRef.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  };

  const openNode = (id: string) => {
    if (id === mint) setSelection({ type: "node", id });
    else openPage(rootsHref(id));
  };

  const runFind = () => {
    const q = find.trim().toLowerCase();
    if (!q) return;
    for (const n of net.nodes.values()) {
      if (n.tier === "core") continue;
      if (n.id.toLowerCase().startsWith(q) || titleOf(n.id, tokenView).toLowerCase().includes(q)) {
        setSelection({ type: "node", id: n.id });
        setNotice(null);
        return;
      }
    }
    setNotice(`Nothing in this picture matches "${find.trim()}".`);
  };

  // --- replay -----------------------------------------------------------------

  const count = steps.length;
  const current = replay.at === null || count === 0 ? null : clamp(Math.floor(replay.at), 0, count - 1);
  const onReplay = useCallback((at: number | null, playing: boolean) => setReplay((r) => ({ rev: r.rev, at, playing })), []);
  const togglePlay = () =>
    setReplay((r) =>
      r.playing
        ? { rev: r.rev + 1, at: clamp(Math.floor(r.at ?? 0), 0, Math.max(0, count - 1)), playing: false }
        : { rev: r.rev + 1, at: r.at === null || r.at >= count - 1 ? 0 : r.at, playing: true },
    );
  const stepBy = (d: number) =>
    setReplay((r) => {
      const from = r.at === null ? (d < 0 ? count : -1) : Math.floor(r.at);
      return { rev: r.rev + 1, at: clamp(from + d, 0, Math.max(0, count - 1)), playing: false };
    });
  const scrubTo = (value: number) => setReplay((r) => ({ rev: r.rev + 1, at: clamp(value - 1, 0, Math.max(0, count - 1)), playing: false }));
  const showAll = () => setReplay((r) => ({ rev: r.rev + 1, at: null, playing: false }));
  const step = current === null ? null : steps[current];
  const stepText = step
    ? step.to === mint
      ? `${titleOf(step.from, tokenView)} burned ${formatCompact(step.amount, step.decimals)} ${symbol}`
      : step.from === mint
        ? `${formatCompact(step.amount, step.decimals)} ${symbol} newly minted to ${titleOf(step.to, tokenView)}`
        : `${titleOf(step.from, tokenView)} sent ${formatCompact(step.amount, step.decimals)} ${symbol} to ${titleOf(step.to, tokenView)}`
    : "";

  // --- states ------------------------------------------------------------------

  const loaded = txs.length;
  const firstLoad = !slice || (slice.status === "loading" && loaded === 0);
  const reading = !slice || slice.status === "loading";
  const failedPage = slice?.status === "error" ? slice : null;
  const hubs = [...net.nodes.values()].filter((n) => n.tier === "hub").length;
  const listedCount = [...net.nodes.values()].filter((n) => n.rank !== null && n.tier !== "hub").length;
  // The legend names only what the picture shows.
  const marks = new Set<string>();
  for (const n of net.nodes.values()) {
    const trade = tradeOf(n);
    if (n.tier === "core") continue;
    if (trade) marks.add(trade);
    if (n.tier === "hub") marks.add("held");
    else marks.add(n.balance === null ? "unread" : n.balance > ZERO ? "holds" : "none");
  }
  if (net.burned > ZERO) marks.add("burn");

  return (
    <>
      <HolderCheck state={holderCheck} launch={launch} mint={token?.mint ?? mintInfo} view={tokenView} failed={token?.holdersError ?? tokenError} onOpen={openHolders} />
      <section className={`page ${ex.network}`} aria-label={`Token map of ${symbol}`}>
        <div className={ex.frame}>
          <div className={ex.toolbar}>
            <div className={ex.toolGroup}>
              {count > 1 && !reduced && (
                <button type="button" className={ex.toolButton} onClick={togglePlay}>
                  {replay.playing ? <IconPause size={14} /> : <IconPlay size={14} />}
                  {replay.playing ? "Pause" : replay.at === null ? "Replay the transfers" : "Continue"}
                </button>
              )}
              {count > 1 && (
                <div className={styles.steps} role="group" aria-label="Step through the transfers">
                  <button type="button" onClick={() => stepBy(-1)} aria-label="Previous transfer" disabled={current === 0}>
                    <IconStepBack size={14} />
                  </button>
                  <button type="button" onClick={() => stepBy(1)} aria-label="Next transfer" disabled={current === count - 1}>
                    <IconStepForward size={14} />
                  </button>
                </div>
              )}
              {replay.at !== null && (
                <button type="button" className={ex.toolButton} onClick={showAll}>
                  Show all transfers
                </button>
              )}
            </div>
            <div className={ex.toolGroup}>
              <form
                className={ex.find}
                onSubmit={(e) => {
                  e.preventDefault();
                  runFind();
                }}
              >
                <IconSearch size={14} />
                <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find address" aria-label="Find an address or name in this picture" spellCheck={false} />
              </form>
              <div className={ex.segmented} role="group" aria-label="View">
                <button type="button" aria-pressed={view === "graph"} onClick={() => setView("graph")}>
                  <IconGraph size={14} /> Network
                </button>
                <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>
                  <IconList size={14} /> List
                </button>
              </div>
            </div>
          </div>

          {count > 1 && (
            <div className={styles.replay}>
              <input
                type="range"
                className={styles.scrub}
                min={1}
                max={count}
                step={1}
                value={current === null ? count : current + 1}
                onChange={(e) => scrubTo(Number(e.target.value))}
                aria-label="Position in the loaded transfers"
                aria-valuetext={current === null ? `All ${count} transfers` : `Transfer ${current + 1} of ${count}. ${stepText}`}
                style={{ "--p": `${count <= 1 ? 100 : (((current === null ? count : current + 1) - 1) / (count - 1)) * 100}%` } as CSSProperties}
              />
              <p className={styles.caption}>
                {current === null || !step ? (
                  <span>
                    All <span className="num">{count}</span> transfers of the loaded period, oldest to newest.
                  </span>
                ) : (
                  <>
                    <span className="num">
                      {current + 1} of {count}
                    </span>
                    <span className="num">{utcStamp(step.blockTime)}</span>
                    <span className={styles.what}>{stepText}</span>
                  </>
                )}
              </p>
            </div>
          )}

          <p className={ex.notice} role="status">
            {notice}
          </p>

          {failedPage && (
            <div className={ex.failed} role="alert">
              <p>
                {failedPage.pages > 0 && <strong>Older activity was not loaded. </strong>}
                {failedPage.error?.message}
              </p>
              <button type="button" className="btn btn-primary btn-small" onClick={onRetry}>
                Try again
              </button>
            </div>
          )}

          <div className={`${ex.stage} ${styles.tall}`}>
            <div className={view === "graph" ? `${ex.canvasWrap} ground` : ex.canvasWrap}>
              {reading && <span className={ex.sweep} aria-hidden="true" />}
              {view === "graph" ? (
                <>
                  <TokenCanvas
                    net={net}
                    positions={positions}
                    options={options}
                    shape={shape}
                    supply={supply}
                    split={split}
                    describe={describe}
                    describeEdge={describeEdge}
                    selection={validSelection}
                    onSelect={setSelection}
                    onOpen={openNode}
                    busy={reading}
                    steps={steps}
                    replay={replay}
                    onReplay={onReplay}
                    arrived={arrived}
                    label={`Token map of ${symbol}: ${net.nodes.size - 1} addresses around the token, ${hubs} of them controlled by programs and ${listedCount} among the largest accounts. The list view holds the same information as tables.`}
                  />
                  {firstLoad && (
                    <p className={ex.reading} role="status">
                      Reading transactions from Solana
                    </p>
                  )}
                  {!firstLoad && net.nodes.size === 1 && !failedPage && (
                    <div className={ex.empty}>
                      <p>{loaded === 0 ? "No transactions were found for this token." : `None of the ${loaded} loaded transactions moved ${symbol} between two owners.`}</p>
                    </div>
                  )}
                  <ul className={`${ex.legend} ${styles.marks}`} aria-label="Legend">
                    {LEGEND.map(([mark, style, text]) =>
                      marks.has(mark) ? (
                        <li key={mark}>
                          <i className={styles[style]} /> {text}
                        </li>
                      ) : null,
                    )}
                  </ul>
                </>
              ) : (
                <TokenList view={tokenView} selection={validSelection} onSelect={setSelection} />
              )}
            </div>

            <aside ref={panelRef} className={ex.panel} aria-label="Details">
              {selectedNode && selectedNode.tier === "core" ? (
                <HoldersPanel view={tokenView} token={token} tokenError={tokenError} onRetry={retryToken} conc={conc} signs={signs} launch={launch} onSelect={setSelection} onClose={() => setSelection(null)} />
              ) : selectedNode ? (
                <TokenNodePanel key={selectedNode.id} view={tokenView} node={selectedNode} signs={signs.get(selectedNode.id)} onSelect={setSelection} onClose={() => setSelection(null)} />
              ) : selectedEdge ? (
                <EdgePanel key={selectedEdge.id} edge={selectedEdge} from={endOf(selectedEdge.from, false)} to={endOf(selectedEdge.to, true)} meta={names} onClose={() => setSelection(null)} />
              ) : (
                <TokenOverview
                  view={tokenView}
                  slice={slice}
                  arrived={arrived}
                  conc={conc}
                  holdersError={token?.holdersError ?? tokenError}
                  launch={launch}
                  onLoadMore={onLoadMore}
                  onSelect={setSelection}
                  onOpenLaunch={openLaunch}
                />
              )}
            </aside>
          </div>

          <p className={ex.caution}>
            A line is an observed transfer of {symbol}. It does not show who controls an address and is not evidence of common ownership.
          </p>
        </div>
      </section>

      <PressureTest key={mint} mint={mint} view={tokenView} conc={conc} holders={holderCheck} />

      <div className={`page ${tokenStyles.panel}`}>
        <TokenPrice mint={mint} symbol={symbol} />
        {token ? (
          <TokenSections token={token} large />
        ) : tokenError ? (
          <div className={sheet.notice} role="alert">
            <p>
              <strong>The token&apos;s rules could not be read.</strong> {tokenError}
            </p>
            <p className={sheet.actions}>
              <button type="button" className="btn btn-line btn-small" onClick={retryToken}>
                Try again
              </button>
            </p>
          </div>
        ) : (
          <p className={tokenStyles.reading} role="status">
            Reading the mint from Solana.
          </p>
        )}
      </div>
    </>
  );
}
