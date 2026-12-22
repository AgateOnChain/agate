import { AGATE_TOKEN, ownProject } from "./agate";

/**
 * Projects Agate lists by name.
 *
 * Every entry was checked against Solana mainnet on the date given: the mint
 * exists, and its on-chain name and symbol match. Descriptions are a short
 * neutral summary of what the project says about itself on its own website.
 * Being listed here is not an endorsement, a rating or a partnership.
 */

export interface Provenance {
  /** Where the value comes from, in words a reader can check. */
  source: string;
  /** "chain": read from Solana by Agate. "project": stated by the project, not verified by Agate. */
  basis: "chain" | "project";
}

export interface DocumentedWallet {
  address: string;
  /** What the project says this wallet is for. */
  role: string;
  provenance: Provenance;
}

export interface Project {
  slug: string;
  name: string;
  symbol: string;
  mint: string;
  decimals: number;
  tokenProgram: "spl-token" | "token-2022";
  summary: string;
  site: string;
  /** Where the token launched, as stated by the project or visible from the mint address. */
  venue: string;
  checkedOn: string;
  provenance: {
    mint: Provenance;
    summary: Provenance;
  };
  /** Wallets the project itself has published. Agate reads their activity; it does not vouch for the roles. */
  wallets?: DocumentedWallet[];
  /** How the project says it uses its funds, in its own terms. */
  statedPolicy?: { text: string; provenance: Provenance };
  /** What Agate needs to read the project's treasury activity. All of it is the project's own statement. */
  treasury?: {
    /** The published wallet that income arrives in. */
    income: string;
    /** How the project says each claim is divided. `wallet` is a published wallet; without it the part stays where it arrived. */
    statedSplit: { label: string; wallet?: string; percent: number }[];
    /** The published wallet the project says buys its token back and burns it, and the share of its receipts it says it uses for that. */
    statedBurn?: { wallet: string; percentOfReceipts: number; text: string };
    provenance: Provenance;
  };
  /** Units in existence when the token was created, in base units, when a source for it is known. */
  creationSupply?: { amount: string; provenance: Provenance };
}

const CHECKED = "2026-12-22";

const OWN = ownProject();

export const PROJECTS: Project[] = [
  // Agate's own token leads the list once it exists.
  ...(OWN ? [OWN] : []),
  {
    slug: "tech-fun",
    name: "tech.fun",
    symbol: "TECH",
    mint: "7tbuLDPa5RFZcZDPRrJG3PaaDw2g5LEpiawkHhPDtech",
    decimals: 9,
    tokenProgram: "spl-token",
    summary: "Launchpad for technology projects on Solana.",
    site: "https://tech.fun",
    venue: "tech.fun",
    checkedOn: CHECKED,
    provenance: {
      mint: { source: "Mint address shown on tech.fun, name and symbol read from the mint's metadata account", basis: "chain" },
      summary: { source: "tech.fun brand kit", basis: "project" },
    },
  },
  {
    slug: "mermail",
    name: "Mermail",
    symbol: "MER",
    mint: "B7e4nEFFZcPj5i1E3pg8HNfm4LFucAUNVQZ82Yd3tech",
    decimals: 9,
    tokenProgram: "spl-token",
    summary: "Email inboxes and wallet access for AI agents.",
    site: "https://mermail.app",
    venue: "tech.fun",
    checkedOn: CHECKED,
    provenance: {
      mint: { source: "Mint address shown on tech.fun, name and symbol read from the mint's metadata account", basis: "chain" },
      summary: { source: "mermail.app", basis: "project" },
    },
  },
  {
    slug: "bopzop",
    name: "bopzop",
    symbol: "BOPZOP",
    mint: "2woXqTQ8GwzwRvheTKYpuJGHFfufxNm4sPDSg6UWyfoX",
    decimals: 9,
    tokenProgram: "spl-token",
    summary: "Social trading terminal for Solana.",
    site: "https://bopzop.trade",
    venue: "tech.fun",
    checkedOn: CHECKED,
    provenance: {
      mint: { source: "Mint address shown on bopzop.trade and tech.fun, name and symbol read from the mint's metadata account", basis: "chain" },
      summary: { source: "bopzop.trade", basis: "project" },
    },
  },
  {
    slug: "rings",
    name: "Rings",
    symbol: "RINGS",
    mint: "65iH8k736QNhuUHm1tt8X7yJXpJ517HPPq8BrVdwring",
    decimals: 6,
    tokenProgram: "spl-token",
    summary: "Private trading on Solana.",
    site: "https://rings.run",
    venue: "Solana",
    checkedOn: CHECKED,
    provenance: {
      mint: { source: "Mint address shown on rings.run, name read from the mint's metadata account", basis: "chain" },
      summary: { source: "rings.run", basis: "project" },
    },
  },
  {
    slug: "snowball",
    name: "Snowball",
    symbol: "SNOWBALL",
    mint: "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump",
    decimals: 6,
    tokenProgram: "token-2022",
    summary: "Holder-run Solana coin that publishes the wallets its creator fees pass through.",
    site: "https://snowball.fun",
    venue: "pump.fun",
    checkedOn: CHECKED,
    provenance: {
      mint: { source: "Mint address shown on snowball.fun, name and symbol read from the mint's Token-2022 metadata", basis: "chain" },
      summary: { source: "snowball.fun", basis: "project" },
    },
    wallets: [
      {
        address: "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT",
        role: "Fee wallet",
        provenance: { source: "snowball.fun/fees", basis: "project" },
      },
      {
        address: "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4",
        role: "Market maker bot",
        provenance: { source: "snowball.fun/bot", basis: "project" },
      },
      {
        address: "AZ8A7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5",
        role: "Team",
        provenance: { source: "snowball.fun/fees", basis: "project" },
      },
    ],
    statedPolicy: {
      text: "Creator fees are split when they are claimed: 40% to the market maker bot, 20% to the team, 40% stays in the fee wallet. The bot burns one fifth of the fees it receives.",
      provenance: { source: "snowball.fun/fees and snowball.fun/bot, as published on 18 Dec 2026", basis: "project" },
    },
    treasury: {
      income: "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT",
      statedSplit: [
        { label: "Market maker bot", wallet: "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4", percent: 40 },
        { label: "Team", wallet: "AZ8A7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5", percent: 20 },
        { label: "Stays in the fee wallet", percent: 40 },
      ],
      statedBurn: {
        wallet: "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4",
        percentOfReceipts: 20,
        text: "One fifth of what the bot receives can only buy the token and burn it.",
      },
      provenance: { source: "snowball.fun/fees and snowball.fun/bot, as published on 18 Dec 2026", basis: "project" },
    },
    creationSupply: {
      amount: "1000000000000000",
      provenance: {
        source: "pump.fun creates every coin with one billion tokens. Agate has not read this mint's creation transaction.",
        basis: "project",
      },
    },
  },
];

const bySlug = new Map(PROJECTS.map((p) => [p.slug, p]));
const byMint = new Map(PROJECTS.map((p) => [p.mint, p]));
const byWallet = new Map<string, { project: Project; wallet: DocumentedWallet }>();
for (const p of PROJECTS) for (const w of p.wallets ?? []) byWallet.set(w.address, { project: p, wallet: w });

export const projectBySlug = (slug: string) => bySlug.get(slug);
/** Projects whose published wallets Agate can read as a treasury. */
export const treasuryProjects = () => PROJECTS.filter((p) => p.treasury && p.wallets?.length);
/** Where a project's treasury reading lives. Agate's own is the Treasury page itself. */
export const treasuryHref = (project: Pick<Project, "slug">) => (project.slug === AGATE_TOKEN.slug ? "/treasury" : `/projects/${project.slug}/treasury`);
export const projectByMint = (mint: string) => byMint.get(mint);
export const documentedWallet = (address: string) => byWallet.get(address);

/** Name search over the registry. Case-insensitive, matches name, symbol and slug. */
export function searchProjects(query: string, limit = 6): Project[] {
  const q = query.trim().toLowerCase().replace(/^\$/, "");
  if (!q) return [];
  const scored: [number, Project][] = [];
  for (const p of PROJECTS) {
    const name = p.name.toLowerCase();
    const symbol = p.symbol.toLowerCase();
    let score = 0;
    if (symbol === q || name === q) score = 100;
    else if (symbol.startsWith(q) || name.startsWith(q)) score = 60;
    else if (name.includes(q) || symbol.includes(q) || p.slug.includes(q)) score = 30;
    else if (p.mint.toLowerCase().startsWith(q)) score = 20;
    if (score) scored.push([score, p]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map(([, p]) => p);
}

/** Real addresses offered as starting points. Each is public and documented by its project. */
export const EXAMPLES: { label: string; hint: string; id: string }[] = [
  { label: "A fee wallet that splits its income", hint: "Wallet published by Snowball", id: "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT" },
  { label: "A wallet that buys back and burns", hint: "Wallet published by Snowball", id: "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4" },
  { label: "A token mint", hint: "$TECH", id: "7tbuLDPa5RFZcZDPRrJG3PaaDw2g5LEpiawkHhPDtech" },
  {
    label: "A buyback and burn in one transaction",
    hint: "Transaction",
    id: "B9Cqtv9yNCbEKqsDH7cjG1V9BNp6aJroYsp3hJTyMbKQ9K24Yjp7eTxe9ixUtoB4N2Z8J7fhsd8TVmRhefJQ8nm",
  },
];
