import { rootsHref } from "@/lib/look";
import { documentedWallet, projectByMint, projectBySlug } from "@/lib/registry/projects";
import { formatUnits, percentOf, shortAddress, utcStamp } from "@/lib/solana/format";
import { allotLines, continuingLines } from "@/lib/treasury/flow";

/**
 * Turns one recorded reading of a project's published wallets into what the home page
 * figures draw. The recording is made from Solana mainnet by `tests/live/record-treasury.live.ts`.
 * Nothing here is invented: every number is a sum of transfers in the recorded period, and the
 * page says when the reading was made.
 *
 * The home page shows Agate's own wallets this way once its token exists. Until then it has
 * no recording and shows no figures. The recording of another project in `tests/fixtures`
 * keeps this module under test.
 */

const WSOL = "So11111111111111111111111111111111111111112";
const ZERO = BigInt(0);

interface RecordedEdge {
  from: string | null;
  to: string | null;
  kind: string;
  asset: string;
  decimals: number;
  amount: string;
  transfers: number;
  latest: { sig: string; blockTime: number | null; slot: number };
}

interface RecordedAccount {
  kind: string | null;
  ownerProgram: string | null;
  ownerName: string | null;
  label: { name: string; source: string } | null;
}

export interface Recording {
  project: string;
  recordedAt: string;
  period: { after: number | null; until: number | null; wholeHistory: boolean };
  wallets: Record<string, { counted: number; loaded: number }>;
  claims: {
    count: number;
    claimed: string;
    sources: string[];
    sent: Record<string, string>;
    sentIn: Record<string, number>;
    sentElsewhere: string;
    stayed: string;
  };
  burns: {
    wallet: string;
    count: number;
    burned: string;
    bought: string;
    spent: string;
    paid: string;
    received: string;
    matched: { burns: number; received: string; paid: string } | null;
    list: { sig: string; blockTime: number | null; burned: string; bought: string; spent: string; paid: string | null }[];
  } | null;
  supply: { amount: string; decimals: number; mintAuthority: string | null } | null;
  edges: RecordedEdge[];
  accounts: Record<string, RecordedAccount>;
  tokens: Record<string, { symbol?: string | null; decimals: number | null }>;
}

// --- names ---------------------------------------------------------------

interface Naming {
  title: string;
  /** On whose word the name is. Absent for a bare address. */
  source?: string;
}

function naming(rec: Recording, address: string): Naming {
  const account = rec.accounts[address];
  if (account?.label) return { title: account.label.name, source: account.label.source };
  const doc = documentedWallet(address);
  if (doc) return { title: `${doc.project.name} ${doc.wallet.role.toLowerCase()}`, source: `Role stated by the project (${doc.wallet.provenance.source})` };
  if (account?.kind === "program-account" && account.ownerName) return { title: `${account.ownerName} account`, source: `Owned by the ${account.ownerName} program` };
  return { title: shortAddress(address) };
}

function unit(rec: Recording, asset: string): string {
  if (asset === "SOL") return "SOL";
  if (asset === WSOL) return "wrapped SOL";
  return projectByMint(asset)?.symbol ?? rec.tokens[asset]?.symbol ?? shortAddress(asset);
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// --- the root figure -----------------------------------------------------

export type RootNodeKind = "core" | "wallet" | "program" | "burned" | "group";

export interface RootNode {
  id: string;
  kind: RootNodeKind;
  title: string;
  /** Second line of the label. */
  sub: string;
  /** On whose word the name is, or what the address is. */
  note: string;
  /** The explorer page of the address, when the node is one address. */
  href?: string;
  /** 0: the wallet the figure starts from. 1: its counterparties. 2: those of the followed wallet. */
  level: 0 | 1 | 2;
  parent: string | null;
  /** Which side of its parent it grows on: -1 sent value to it, 1 received value from it. */
  side: -1 | 1;
  /** The counterparty whose own connections make up level 2. */
  followed?: boolean;
  /** For a group: how many addresses it stands for. */
  members?: number;
}

export interface RootEdge {
  id: string;
  /** Direction of value. */
  from: string;
  to: string;
  level: 1 | 2;
  transfers: number;
  /** What moved, one line per asset. */
  moved: string[];
  latest: { sig: string; time: string } | null;
  burn: boolean;
  /** In an illustration: what a root of this kind shows, in a sentence. */
  explain?: string;
}

export interface RootFigureData {
  /** True for the drawing that explains how a reading looks. It has no addresses and no amounts. */
  illustration?: boolean;
  nodes: RootNode[];
  edges: RootEdge[];
  /** How many addresses the figure stands for, counting every member of a group. */
  addresses: number;
  /** Transfers behind the roots drawn, burns not included. */
  transfers: number;
  burns: number;
}

interface Pair {
  from: string;
  to: string;
  transfers: number;
  assets: { asset: string; decimals: number; amount: bigint; transfers: number }[];
  latest: RecordedEdge["latest"];
  burn: boolean;
}

function pairs(rec: Recording): Pair[] {
  const out = new Map<string, Pair>();
  for (const e of rec.edges) {
    if (!e.from) continue;
    const to = e.kind === "burn" ? `burned:${e.asset}` : e.to;
    if (!to) continue;
    const key = `${e.from}>${to}`;
    const pair = out.get(key) ?? { from: e.from, to, transfers: 0, assets: [], latest: e.latest, burn: e.kind === "burn" };
    pair.transfers += e.transfers;
    pair.assets.push({ asset: e.asset, decimals: e.decimals, amount: BigInt(e.amount), transfers: e.transfers });
    if (e.latest.slot > pair.latest.slot) pair.latest = e.latest;
    out.set(key, pair);
  }
  return [...out.values()];
}

const movedLines = (rec: Recording, pair: Pair) =>
  pair.assets
    .slice()
    .sort((a, b) => b.transfers - a.transfers)
    .map((a) => `${formatUnits(a.amount, a.decimals)} ${unit(rec, a.asset)} in ${pair.burn ? plural(a.transfers, "burn") : plural(a.transfers, "transfer")}`);

const GROUP_FROM = 4;
const MAX_PER_SIDE = 4;

function nodeFor(rec: Recording, id: string, level: 1 | 2, parent: string, side: -1 | 1, transfers: number, burn: boolean): RootNode {
  if (id.startsWith("burned:")) {
    const mint = id.slice("burned:".length);
    return {
      id,
      kind: "burned",
      title: `Burned ${unit(rec, mint)}`,
      sub: plural(transfers, "burn"),
      note: "Removed from the supply by a burn instruction. Not an address.",
      level,
      parent,
      side,
    };
  }
  const name = naming(rec, id);
  const kind = rec.accounts[id]?.kind;
  const held = kind === "pda" || kind === "program-account";
  return {
    id,
    kind: held ? "program" : "wallet",
    title: name.title,
    sub: burn ? plural(transfers, "burn") : plural(transfers, "transfer"),
    note: name.source ?? (held ? "An address only a program can move funds from. No name is known for it." : "A wallet. No name is known for it."),
    href: rootsHref(id),
    level,
    parent,
    side,
  };
}

/**
 * Counterparties of `hub`, without `skip`, as nodes and edges on one level.
 * With `outgoingOnly` it keeps the addresses `hub` sent something to, which is what
 * "Follow outgoing transfers" does in the explorer. Where value also came back, that root is kept.
 */
function grow(rec: Recording, all: Pair[], hub: string, level: 1 | 2, skip: Set<string>, outgoingOnly = false): { nodes: RootNode[]; edges: RootEdge[]; members: number } {
  const others = new Map<string, { out?: Pair; in?: Pair }>();
  for (const p of all) {
    if (p.from === hub && !skip.has(p.to)) others.set(p.to, { ...others.get(p.to), out: p });
    else if (p.to === hub && !skip.has(p.from)) others.set(p.from, { ...others.get(p.from), in: p });
  }
  if (outgoingOnly) for (const [id, v] of others) if (!v.out) others.delete(id);

  const nodes: RootNode[] = [];
  const edges: RootEdge[] = [];
  let members = 0;
  const edgeOf = (p: Pair, from: string, to: string): RootEdge => ({
    id: `${from}>${to}`,
    from,
    to,
    level,
    transfers: p.transfers,
    moved: movedLines(rec, p),
    latest: { sig: p.latest.sig, time: utcStamp(p.latest.blockTime) },
    burn: p.burn,
  });

  // Unnamed accounts that one program owns are drawn as one bundle that splits at its end.
  const byOwner = new Map<string, string[]>();
  for (const [id, v] of others) {
    const account = rec.accounts[id];
    if (!account || account.kind !== "program-account" || account.label || account.ownerName || !account.ownerProgram) continue;
    if (v.in) continue; // only plain recipients are bundled
    byOwner.set(account.ownerProgram, [...(byOwner.get(account.ownerProgram) ?? []), id]);
  }
  const grouped = new Set<string>();
  for (const [owner, ids] of byOwner) {
    if (ids.length < GROUP_FROM) continue;
    for (const id of ids) grouped.add(id);
    const total = new Map<string, { decimals: number; amount: bigint; transfers: number }>();
    let transfers = 0;
    let latest = others.get(ids[0])!.out!.latest;
    for (const id of ids) {
      const p = others.get(id)!.out!;
      transfers += p.transfers;
      if (p.latest.slot > latest.slot) latest = p.latest;
      for (const a of p.assets) {
        const t = total.get(a.asset) ?? { decimals: a.decimals, amount: ZERO, transfers: 0 };
        t.amount += a.amount;
        t.transfers += a.transfers;
        total.set(a.asset, t);
      }
    }
    const id = `group:${owner}`;
    nodes.push({
      id,
      kind: "group",
      title: `${ids.length} program accounts`,
      sub: plural(transfers, "transfer"),
      note: `${ids.length} accounts owned by the program ${shortAddress(owner)}. Agate has no name for this program.`,
      level,
      parent: hub,
      side: 1,
      members: ids.length,
    });
    edges.push({
      id: `${hub}>${id}`,
      from: hub,
      to: id,
      level,
      transfers,
      moved: [...total].map(([asset, t]) => `${formatUnits(t.amount, t.decimals)} ${unit(rec, asset)} in ${plural(t.transfers, "transfer")}, across all ${ids.length} accounts`),
      latest: { sig: latest.sig, time: utcStamp(latest.blockTime) },
      burn: false,
    });
    members += ids.length;
  }

  const single = [...others]
    .filter(([id]) => !grouped.has(id))
    .map(([id, v]) => ({ id, ...v, out_: v.out?.transfers ?? 0, in_: v.in?.transfers ?? 0 }))
    .sort((a, b) => b.out_ + b.in_ - (a.out_ + a.in_));
  const perSide = { [-1]: 0, [1]: 0 } as Record<-1 | 1, number>;
  for (const o of single) {
    const side: -1 | 1 = o.out_ >= o.in_ ? 1 : -1;
    if (perSide[side] >= MAX_PER_SIDE) continue; // the busiest connections are shown; the explorer has all of them
    perSide[side] += 1;
    nodes.push(nodeFor(rec, o.id, level, hub, side, o.out_ + o.in_, Boolean(o.out?.burn)));
    if (o.out) edges.push(edgeOf(o.out, hub, o.id));
    if (o.in) edges.push(edgeOf(o.in, o.id, hub));
    members += o.id.startsWith("burned:") ? 0 : 1;
  }
  return { nodes, edges, members };
}

function rootFigure(rec: Recording, core: string, followed: string | null): RootFigureData {
  const all = pairs(rec);
  const name = naming(rec, core);
  const coreNode: RootNode = {
    id: core,
    kind: "core",
    title: name.title,
    sub: "The wallet you start from",
    note: name.source ?? "A wallet.",
    href: rootsHref(core),
    level: 0,
    parent: null,
    side: 1,
  };
  const first = grow(rec, all, core, 1, new Set());
  const follow = followed ? first.nodes.find((n) => n.id === followed && n.side === 1) : undefined;
  const second = follow ? grow(rec, all, follow.id, 2, new Set([core]), true) : { nodes: [], edges: [], members: 0 };
  if (follow) follow.followed = true;
  const edges = [...first.edges, ...second.edges];
  return {
    nodes: [coreNode, ...first.nodes, ...second.nodes],
    edges,
    addresses: 1 + first.members + second.members,
    transfers: edges.reduce((n, e) => n + (e.burn ? 0 : e.transfers), 0),
    burns: edges.reduce((n, e) => n + (e.burn ? e.transfers : 0), 0),
  };
}

// --- the flow figure and the comparison ----------------------------------

export interface HomeFlow {
  lines: number;
  source: { label: string; amount: string; note?: string; href?: string };
  hub: { label: string; amount: string; note?: string; href?: string };
  parts: { key: string; label: string; amount: string; note?: string; href?: string; lines: number; tone: "ink" | "mid" | "pale" | "dotted" }[];
  burn: { label: string; amount: string; note?: string; lines: number } | null;
}

export interface ComparisonRow {
  key: string;
  label: string;
  /** What the project says, in percent. Null when it states nothing for this part. */
  stated: number | null;
  /** What the recorded transfers add up to, in percent, cut after two decimals. */
  observed: string;
  /** What the percentage is a share of. */
  of: string;
  amount: string;
}

const LINES = 50;
const sol = (lamports: bigint, max = 4) => formatUnits(lamports, 9, { maxFraction: max });

function flowAndComparison(rec: Recording) {
  const project = projectBySlug(rec.project)!;
  const treasury = project.treasury!;
  const claimed = BigInt(rec.claims.claimed);
  const burner = treasury.statedBurn?.wallet;
  const wallets = treasury.statedSplit.filter((s) => s.wallet);
  wallets.sort((a, b) => Number(b.wallet === burner) - Number(a.wallet === burner));

  const tones = ["ink", "mid"] as const;
  const parts: { key: string; label: string; wallet?: string; stated: number | null; amount: bigint; tone: HomeFlow["parts"][number]["tone"] }[] = wallets.map((s, i) => ({
    key: s.wallet!,
    label: s.label,
    wallet: s.wallet,
    stated: s.percent,
    amount: BigInt(rec.claims.sent[s.wallet!] ?? "0"),
    tone: tones[Math.min(i, tones.length - 1)],
  }));
  const elsewhere = BigInt(rec.claims.sentElsewhere);
  if (elsewhere > ZERO) parts.push({ key: "elsewhere", label: "Sent to other addresses", stated: null, amount: elsewhere, tone: "dotted" });
  const stays = treasury.statedSplit.find((s) => !s.wallet);
  parts.push({ key: "stayed", label: stays?.label ?? "Stayed in the income wallet", stated: stays?.percent ?? null, amount: BigInt(rec.claims.stayed), tone: "pale" });

  const counts = allotLines(
    parts.map((p) => (p.amount > ZERO ? p.amount : ZERO)),
    LINES,
  );
  const source = rec.claims.sources.length === 1 ? rec.claims.sources[0] : null;
  const incomeRole = documentedWallet(treasury.income)?.wallet.role ?? "Income wallet";
  const burns = rec.burns;
  const paid = burns ? BigInt(burns.paid) : ZERO;

  const flow: HomeFlow = {
    lines: LINES,
    source: {
      label: source ? naming(rec, source).title : `${rec.claims.sources.length} program-controlled accounts`,
      amount: `${sol(claimed)} SOL`,
      note: `in ${plural(rec.claims.count, "claim")}`,
      href: source ? rootsHref(source) : undefined,
    },
    hub: { label: incomeRole, amount: `${sol(claimed)} SOL`, note: "claimed", href: rootsHref(treasury.income) },
    parts: parts.map((p, i) => ({
      key: p.key,
      label: p.label,
      amount: `${sol(p.amount)} SOL`,
      note: `${percentOf(p.amount, claimed, 2)}%`,
      href: p.wallet ? rootsHref(p.wallet) : undefined,
      lines: counts[i],
      tone: p.tone,
    })),
    burn:
      burns && burner && paid > ZERO && parts[0]?.wallet === burner
        ? {
            label: `Burned ${project.symbol}`,
            amount: `${formatUnits(burns.burned, project.decimals, { maxFraction: 2 })} ${project.symbol}`,
            note: `for ${sol(paid)} SOL`,
            lines: continuingLines(counts[0], paid, BigInt(burns.received)),
          }
        : null,
  };

  const comparison: ComparisonRow[] = parts
    .filter((p) => p.stated !== null)
    .map((p) => ({ key: p.key, label: p.label, stated: p.stated, observed: percentOf(p.amount, claimed, 2) ?? "0.00", of: "of the SOL claimed", amount: `${sol(p.amount)} SOL` }));
  if (burns?.matched && treasury.statedBurn && BigInt(burns.matched.received) > ZERO) {
    comparison.push({
      key: "burn",
      label: `Paid for burned ${project.symbol}`,
      stated: treasury.statedBurn.percentOfReceipts,
      observed: percentOf(burns.matched.paid, burns.matched.received, 2) ?? "0.00",
      of: "of what the bot received before those burns",
      amount: `${sol(BigInt(burns.matched.paid))} SOL`,
    });
  }
  return { flow, comparison, project, treasury };
}

// --- everything the home page needs --------------------------------------

/** Everything the home page draws from one recording. */
export function readingFrom(rec: Recording) {
  const { flow, comparison, project, treasury } = flowAndComparison(rec);
  const recordedAt = Math.floor(Date.parse(rec.recordedAt) / 1000);
  const transactions = Object.values(rec.wallets).reduce((n, w) => n + w.counted, 0);
  return {
    project: { slug: project.slug, name: project.name, symbol: project.symbol, site: project.site },
    recorded: utcStamp(recordedAt),
    period: { after: rec.period.after === null ? null : utcStamp(rec.period.after), until: utcStamp(rec.period.until), wholeHistory: rec.period.wholeHistory },
    /** Wallet transactions inside the period, counted per wallet read. One transaction can count for two wallets. */
    transactions,
    walletsRead: Object.keys(rec.wallets).length,
    claims: { count: rec.claims.count, claimed: `${sol(BigInt(rec.claims.claimed), 9)} SOL` },
    burns: rec.burns ? { count: rec.burns.count, burned: `${formatUnits(rec.burns.burned, project.decimals, { maxFraction: 2 })} ${project.symbol}` } : null,
    statedPolicy: project.statedPolicy ?? null,
    roots: rootFigure(rec, treasury.income, treasury.statedBurn?.wallet ?? null),
    flow,
    comparison,
  };
}

export type HomeReading = ReturnType<typeof readingFrom>;
