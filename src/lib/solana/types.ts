/**
 * Shared data model for everything Agate reads from Solana.
 *
 * Amounts are always decimal strings in base units (lamports, or the token's
 * smallest unit). They are converted to BigInt for arithmetic and never pass
 * through a float on the way from the chain to the screen.
 */

export type Network = "mainnet-beta" | "devnet";

export const SOL_ASSET = "SOL";
export const SOL_DECIMALS = 9;
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** How a movement was established. Shown to the user next to every figure. */
export type Basis =
  /** A parsed transfer, burn or mint instruction inside the transaction. */
  | "instruction"
  /** Derived from the difference between pre- and post-balances. */
  | "balance-change";

export type MovementKind =
  | "transfer"
  | "burn"
  | "mint"
  | "account-funding"
  | "account-close"
  | "program-settled";

export interface Movement {
  /** Transaction signature. */
  sig: string;
  /** Instruction path, e.g. "2" (outer) or "2.1" (inner). "bal" for balance-derived rows. */
  ix: string;
  kind: MovementKind;
  basis: Basis;
  /** "SOL" or the token mint address. */
  asset: string;
  decimals: number;
  /** Base units, decimal string. */
  amount: string;
  /** Owner wallet (tokens) or system account (SOL). Null when the chain data does not establish it. */
  from: string | null;
  to: string | null;
  /**
   * The accounts that were debited and credited, when they are not `from` and
   * `to` themselves: the token accounts of a token movement, and for SOL an
   * account that belongs to that party, such as rent paid into its token account.
   */
  fromAccount?: string;
  toAccount?: string;
  /** Program that executed the instruction. */
  program: string;
  /** Token-2022 transfer fee withheld, base units. */
  fee?: string;
}

export type TxCategory =
  | "transfer"
  | "swap"
  /** Touched an exchange or liquidity program without a clear swap by a signer. */
  | "dex"
  | "burn"
  | "mint"
  | "lock"
  | "stake"
  | "account"
  | "program";

export interface ParsedTx {
  sig: string;
  slot: number;
  /** Unix seconds, null when the node does not have it. */
  blockTime: number | null;
  status: "success" | "failed";
  /** Short error text for failed transactions. */
  error?: string;
  /** Network fee in lamports. */
  fee: string;
  feePayer: string;
  signers: string[];
  /** Every program invoked, outer and inner, de-duplicated, in order of first use. */
  programs: string[];
  category: TxCategory;
  movements: Movement[];
  /** Net SOL change per account in lamports (post minus pre), only non-zero entries. */
  solChanges: Record<string, string>;
  /** Net token change per owner and mint, base units. Key: `${owner}:${mint}`. */
  tokenChanges: Record<string, string>;
  /** Decimals of every mint seen in this transaction. */
  mintDecimals: Record<string, number>;
  /** Token accounts seen in this transaction and who owns them, as recorded on chain. */
  tokenAccounts: Record<string, { mint: string; owner: string | null }>;
  memo?: string;
}

export type AccountKind =
  /** Owned by the System Program, address on the ed25519 curve: a keypair can sign for it. */
  | "wallet"
  /** Address off the curve: no private key exists, only a program can move its funds. */
  | "pda"
  | "token-account"
  | "mint"
  | "program"
  | "program-account"
  | "unfunded";

export interface AccountSummary {
  address: string;
  kind: AccountKind;
  /** Program that owns the account. */
  ownerProgram: string | null;
  lamports: string;
  executable: boolean;
  /** For token accounts. */
  tokenAccount?: { mint: string; owner: string; amount: string; decimals: number };
  /** For mints. */
  mint?: MintInfo;
  /** For the account bond.rip keeps of a launch: the mint, and the account of its bonding curve. */
  bond?: { mint: string; pool: string };
  label?: KnownLabel;
}

export interface MintInfo {
  address: string;
  program: "spl-token" | "token-2022";
  decimals: number;
  supply: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  /** Names of Token-2022 extensions present on the mint. */
  extensions: string[];
  /** What the mint allows, in plain words: who can create tokens, freeze accounts, charge a fee and so on. */
  rules: MintRule[];
}

/** One power or property written into a token's mint account. */
export interface MintRule {
  key: string;
  title: string;
  /**
   * "open": the power exists and someone can use it.
   * "closed": it does not exist or was given up.
   * "note": a property of the token, not a power over holders' balances.
   */
  state: "open" | "closed" | "note";
  /** Short answer shown next to the title. */
  answer: string;
  /** What it means for someone holding the token. */
  text: string;
  /** The addresses that hold the power or run the program, each with its role. */
  holders: { role: string; address: string }[];
}

export interface TokenMetadata {
  mint: string;
  name: string | null;
  symbol: string | null;
  uri: string | null;
  image: string | null;
  /** Where name and symbol were read from. */
  source: "token-2022-extension" | "metaplex" | "registry" | "none";
}

export interface TokenHolding {
  mint: string;
  account: string;
  amount: string;
  decimals: number;
  program: "spl-token" | "token-2022";
}

export type LabelKind =
  | "program"
  | "dex"
  | "lock"
  | "mint"
  | "treasury"
  | "burn"
  | "exchange"
  /** An account a program derives, for one wallet or once for all, recognised by repeating the derivation. */
  | "vault"
  | "system";

export interface KnownLabel {
  name: string;
  kind: LabelKind;
  /** Where the label comes from. Shown in the interface. */
  source: string;
  /** For an account a program derives for a wallet: what its address was derived from. */
  derived?: { wallet: string; program: string; programName: string; seed: string };
}

/** Structured error returned by every API route. */
export interface ApiError {
  error: {
    code:
      | "INVALID_INPUT"
      | "NOT_FOUND"
      | "RATE_LIMITED"
      | "PROVIDER_LIMIT"
      | "PROVIDER_ERROR"
      | "TIMEOUT";
    message: string;
    /** Seconds until a retry makes sense, when known. */
    retryAfter?: number;
  };
}
