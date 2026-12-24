"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { EMBLEM_SHAPE } from "@/lib/agate/shape";
import { useCompact, useReducedMotion } from "@/lib/client/media";
import type { GEdge } from "@/lib/graph/model";
import { exampleShare, tokenFigureSize, tokenIllustration, tokenLabel, TOKEN_FIGURE_CAP, TOKEN_FIGURE_LAYOUT } from "@/lib/home/token";
import { shareText } from "@/lib/solana/format";
import { layoutToken } from "@/lib/token/layout";
import { buildTokenNetwork, transferSteps, type Tier, type TokenNode } from "@/lib/token/network";
import { IconClose, IconPause, IconPlay } from "../icons";
import { TokenCanvas, type ReplayState, type TokenSelection } from "../token/TokenCanvas";
import figure from "./RootFigure.module.css";
import styles from "./TokenFigure.module.css";

/*
 * A token's network, drawn by the explorer's own canvas: the token as a cut stone, the
 * accounts programs control on its inner band, the largest holders around them, and the
 * wallets that traded on the outside.
 *
 * The token is made up and the page says so. What is real is the drawing: the same code
 * builds, places and animates the network of a token a reader opens, so this figure shows
 * what they will get. The text beside it changes with what the reader selects, and the
 * list view carries the same content without the picture.
 */

const ILL = tokenIllustration();
const THOUSAND = BigInt(1000);

const BAND: Record<Tier, string> = { core: "Core", hub: "Inner band", holder: "Middle band", active: "Outer band" };

/** What a real token's page adds for an address on each band. */
const REAL: Record<Exclude<Tier, "core">, string> = {
  hub: "On a real token you also get its address and the program that controls it.",
  holder: "On a real token you also get its address, its place among the largest accounts and the amount it holds.",
  active: "On a real token you also get its address, the amount it holds and every transfer with its signature.",
};

const GUIDE: { term: string; text: string }[] = [
  { term: BAND.hub, text: "Accounts a program controls, such as liquidity pools." },
  { term: BAND.holder, text: "The owners of the largest accounts, each with its share of the supply and drawn as large as that share." },
  { term: BAND.active, text: "Wallets that bought, sold or received the token in the transactions Agate read." },
];

// Fixed functions, so the canvas is not handed a new one with every render.
const describe = (n: TokenNode) => tokenLabel(ILL, n);
const describeEdge = (e: GEdge) => (e.to === ILL.mint ? "Burned" : e.movements.length === 1 ? "One transfer" : "Several transfers");

const labelOf = (pools: number, holders: number, wallets: number) =>
  `Illustration of a token's network. The token stands in the middle as a cut stone. ${pools} liquidity pools stand on its inner band, ${holders} large holders on the middle band, and ${wallets} wallets that bought, sold or received the token on the outer band. Lines join the addresses that exchanged the token, green where it was bought and red where it was sold, and a yellow line returns burned tokens to the core. The list view holds the same content as a table.`;

export function TokenFigure() {
  const stacked = useCompact();
  const reduced = useReducedMotion();
  const [selection, setSelection] = useState<TokenSelection | null>(null);
  const [view, setView] = useState<"network" | "list">("network");
  const [replay, setReplay] = useState<ReplayState>({ rev: 0, at: null, playing: false });
  // The picture is drawn once the reader gets to it, so it grows from the core while they watch.
  const [near, setNear] = useState(false);
  const picture = useRef<HTMLDivElement>(null);
  // Beside its details the picture can be narrower than a phone's, so its own width decides what it draws.
  const [width, setWidth] = useState<number | null>(null);

  const size = tokenFigureSize({ stacked, width });
  const net = useMemo(() => buildTokenNetwork({ mint: ILL.mint, txs: ILL.txs, kinds: ILL.kinds, holders: ILL.holders, balances: ILL.balances, cap: TOKEN_FIGURE_CAP[size] }), [size]);
  const options = TOKEN_FIGURE_LAYOUT[size];
  const positions = useMemo(() => layoutToken(net, EMBLEM_SHAPE, options, ILL.supply), [net, options]);
  const steps = useMemo(() => transferSteps(net), [net]);
  const count = steps.length;

  // A narrower screen draws fewer wallets, so there are other transfers to replay.
  const [replayed, setReplayed] = useState(count);
  if (replayed !== count) {
    setReplayed(count);
    if (replay.at !== null) setReplay((r) => ({ rev: r.rev + 1, at: null, playing: false }));
  }

  useEffect(() => {
    const el = picture.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    const el = picture.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  const valid = selection && (selection.type === "node" ? net.nodes.has(selection.id) : net.edges.has(selection.id)) ? selection : null;
  const node = valid?.type === "node" ? net.nodes.get(valid.id) : undefined;
  const edge = valid?.type === "edge" ? net.edges.get(valid.id) : undefined;
  const clear = () => setSelection(null);
  const selectNode = (id: string) => setSelection({ type: "node", id });

  // --- replay -------------------------------------------------------------------

  const last = Math.max(0, count - 1);
  const current = replay.at === null || count === 0 ? null : Math.min(last, Math.max(0, Math.floor(replay.at)));
  const onReplay = useCallback((at: number | null, playing: boolean) => setReplay((r) => ({ rev: r.rev, at, playing })), []);
  const togglePlay = () => {
    setNear(true);
    setView("network");
    setSelection(null);
    setReplay((r) =>
      r.playing ? { rev: r.rev + 1, at: Math.min(last, Math.max(0, Math.floor(r.at ?? 0))), playing: false } : { rev: r.rev + 1, at: r.at === null || r.at >= last ? 0 : r.at, playing: true },
    );
  };
  const showAll = () => setReplay((r) => ({ rev: r.rev + 1, at: null, playing: false }));
  const step = current === null ? null : steps[current];

  const drawn = [...net.nodes.values()].filter((n) => n.tier !== "core");
  const standing = (tier: Tier) => drawn.filter((n) => n.tier === tier).length;

  return (
    <div className={styles.block}>
      <div className={figure.bar}>
        <p className={figure.source}>An illustration of a token&apos;s network. The token is made up, and so are its percentages.</p>
        <div className={figure.controls}>
          {!reduced && count > 1 && (
            <button type="button" className={figure.toggle} onClick={togglePlay}>
              {replay.playing ? <IconPause size={13} /> : <IconPlay size={13} />}
              {replay.playing ? "Pause" : replay.at === null ? "Replay the transfers" : "Continue"}
            </button>
          )}
          {replay.at !== null && (
            <button type="button" className={figure.toggle} onClick={showAll}>
              Show all transfers
            </button>
          )}
          <div className={figure.segment} role="group" aria-label="How to show the token's network">
            <button type="button" aria-pressed={view === "network"} onClick={() => setView("network")}>
              Network
            </button>
            <button
              type="button"
              aria-pressed={view === "list"}
              onClick={() => {
                setView("list");
                showAll();
              }}
            >
              List
            </button>
          </div>
        </div>
      </div>

      {view === "network" ? (
        <>
          <p className={styles.status}>
            {step ? (
              <span className={`num ${styles.count}`}>
                {current! + 1} of {count}
              </span>
            ) : (
              <span className={styles.hint}>Select the token to see who holds it, or an address or a line to read what it is.</span>
            )}
            <span aria-live="polite">{step ? ILL.story[step.sig] : ""}</span>
          </p>

          <div className={styles.stage}>
            <div ref={picture} className={`ground ${styles.picture}`}>
              <div className={styles.canvas}>
                {near && (
                  <TokenCanvas
                    net={net}
                    positions={positions}
                    options={options}
                    shape={EMBLEM_SHAPE}
                    supply={ILL.supply}
                    split={ILL.split}
                    describe={describe}
                    describeEdge={describeEdge}
                    selection={valid}
                    onSelect={setSelection}
                    onOpen={selectNode}
                    busy={false}
                    steps={steps}
                    replay={replay}
                    onReplay={onReplay}
                    label={labelOf(standing("hub"), standing("holder"), standing("active"))}
                    fixed
                  />
                )}
              </div>
              <ul className={styles.legend} aria-label="Legend">
                <li>
                  <i className={styles.lBuy} /> Bought
                </li>
                <li>
                  <i className={styles.lSell} /> Sold
                </li>
                <li>
                  <i className={styles.lBurn} /> Burned
                </li>
                <li>
                  <i className={styles.lProgram} /> Pool or program
                </li>
                <li>
                  <i className={styles.lHolds} /> Still holds
                </li>
                <li>
                  <i className={styles.lNone} /> Holds none
                </li>
              </ul>
            </div>

            <aside className={styles.aside} aria-label="What the picture shows">
              {node && node.tier === "core" ? (
                <Holders onSelect={selectNode} onClose={clear} />
              ) : node ? (
                <About node={node} onClose={clear} />
              ) : edge ? (
                <Line edge={edge} onClose={clear} />
              ) : (
                <Guide onHolders={() => selectNode(ILL.mint)} />
              )}
            </aside>
          </div>
        </>
      ) : (
        <div className={styles.listing}>
          <table className={figure.table}>
            <thead>
              <tr>
                <th scope="col">Where it stands</th>
                <th scope="col">What it is</th>
                <th scope="col">Example share</th>
                <th scope="col">What the picture shows</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td data-label="Where it stands">{BAND.core}</td>
                <td data-label="What it is">{ILL.names[ILL.mint].heading}</td>
                <td data-label="Example share" className="num">
                  100%
                </td>
                <td data-label="What the picture shows">{ILL.names[ILL.mint].note}</td>
              </tr>
              {drawn.map((n) => (
                <tr key={n.id}>
                  <td data-label="Where it stands">{BAND[n.tier]}</td>
                  <td data-label="What it is">{ILL.names[n.id].heading}</td>
                  <td data-label="Example share" className="num">
                    {exampleShare(ILL, n)}
                  </td>
                  <td data-label="What the picture shows">{ILL.names[n.id].note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className={figure.caption}>
        A line means transfers of the token were observed between two addresses. It does not show who controls an address, and wallets that traded with the same pool are not connected to
        each other by that.
      </p>
    </div>
  );
}

function Head({ over, title, onClose }: { over?: string; title: string; onClose?: () => void }) {
  return (
    <header className={styles.head}>
      <div>
        {over && <p className={styles.over}>{over}</p>}
        <h3 className={styles.title}>{title}</h3>
      </div>
      {onClose && (
        <button type="button" className={styles.close} onClick={onClose} aria-label="Back to how to read the picture">
          <IconClose size={14} />
        </button>
      )}
    </header>
  );
}

function Guide({ onHolders }: { onHolders: () => void }) {
  return (
    <>
      <Head title="How to read it" />
      <dl className={styles.guide}>
        {GUIDE.map((g) => (
          <div key={g.term}>
            <dt>{g.term}</dt>
            <dd>{g.text}</dd>
          </div>
        ))}
      </dl>
      <p className={styles.actions}>
        <button type="button" className="btn btn-primary btn-small" onClick={onHolders}>
          See who holds the token
        </button>
      </p>
    </>
  );
}

function Holders({ onSelect, onClose }: { onSelect: (id: string) => void; onClose: () => void }) {
  const most = ILL.holders[0].amount;
  return (
    <>
      <Head over={BAND.core} title="Who holds the token" onClose={onClose} />
      <p className={styles.note}>The largest accounts, the largest first, with example shares of the supply. A bar is as long as what the account holds.</p>
      <ol className={styles.holders}>
        {ILL.holders.map((h) => {
          const id = h.owner!;
          const width = Number((h.amount * THOUSAND) / most) / 10;
          return (
            <li key={id}>
              <button type="button" onClick={() => onSelect(id)}>
                <span className={styles.who}>
                  <i className={h.programHeld ? styles.held : styles.holds} />
                  {ILL.names[id].heading}
                  <span className={`num ${styles.share}`}>{shareText(h.amount, ILL.supply)}</span>
                </span>
                <span className={styles.track} aria-hidden="true">
                  <span className={h.programHeld ? styles.fillHeld : styles.fill} style={{ "--w": `${width}%` } as CSSProperties} />
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className={styles.real}>
        On a real token every row also carries the address and the amount. Agate also reads the block the token was created in and lists who bought in it.
      </p>
    </>
  );
}

function About({ node, onClose }: { node: TokenNode; onClose: () => void }) {
  const name = ILL.names[node.id];
  return (
    <>
      <Head over={BAND[node.tier]} title={name.heading} onClose={onClose} />
      <p className={styles.holding}>
        <strong className="num">{exampleShare(ILL, node)}</strong> of the supply, as an example
      </p>
      <p className={styles.note}>{name.note}</p>
      {node.tier !== "core" && <p className={styles.real}>{REAL[node.tier]}</p>}
    </>
  );
}

function Line({ edge, onClose }: { edge: GEdge; onClose: () => void }) {
  const burn = edge.to === ILL.mint;
  return (
    <>
      <Head over="A line" title={burn ? "Burned tokens" : "Transfers between two addresses"} onClose={onClose} />
      <dl className={styles.ends}>
        <div>
          <dt>From</dt>
          <dd>{ILL.names[edge.from].heading}</dd>
        </div>
        <div>
          <dt>To</dt>
          <dd>{burn ? "The core, where they leave the supply" : ILL.names[edge.to].heading}</dd>
        </div>
      </dl>
      <p className={styles.note}>
        {burn
          ? "A burn instruction destroyed these tokens, so the line is red and returns them to the core."
          : "The line is as wide as the amount that moved along it. It says that tokens moved, not who controls either address."}
      </p>
      <p className={styles.real}>On a real token you also get every transfer along the line with its amount, its time and its signature.</p>
    </>
  );
}
