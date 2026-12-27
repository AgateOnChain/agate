import type { KnownLabel } from "./types";

/**
 * Addresses Agate recognises by name.
 *
 * Every entry is a publicly documented program or mint. `npm run test:live -- registry`
 * checks against mainnet that each program entry is an executable account and
 * each mint entry is a mint, so a typo cannot ship as a label.
 *
 * A label says what an address is. It never says who controls a wallet.
 */
export const PROGRAMS = {
  system: "11111111111111111111111111111111",
  token: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  token2022: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
  associatedToken: "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  computeBudget: "ComputeBudget111111111111111111111111111111",
  memo: "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  memoV1: "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo",
  stake: "Stake11111111111111111111111111111111111111",
  vote: "Vote111111111111111111111111111111111111111",
  addressLookupTable: "AddressLookupTab1e1111111111111111111111111",
  metaplexMetadata: "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s",
} as const;

const SRC_SOLANA = "Solana program documentation";

/**
 * An address a program derives once, from a fixed text, and signs with for everything it holds.
 * A picture would otherwise show the largest holder of many tokens as a nameless address.
 */
const shared = (name: string, programName: string, seed: string): KnownLabel => ({
  name,
  kind: "vault",
  source: `Derived by the ${programName} program from the text "${seed}". Anyone can repeat the calculation.`,
});

const LABELS: Record<string, KnownLabel> = {
  [PROGRAMS.system]: { name: "System Program", kind: "system", source: SRC_SOLANA },
  [PROGRAMS.token]: { name: "Token Program", kind: "program", source: SRC_SOLANA },
  [PROGRAMS.token2022]: { name: "Token-2022 Program", kind: "program", source: SRC_SOLANA },
  [PROGRAMS.associatedToken]: { name: "Associated Token Program", kind: "program", source: SRC_SOLANA },
  [PROGRAMS.computeBudget]: { name: "Compute Budget", kind: "system", source: SRC_SOLANA },
  [PROGRAMS.memo]: { name: "Memo Program", kind: "program", source: SRC_SOLANA },
  [PROGRAMS.memoV1]: { name: "Memo Program v1", kind: "program", source: SRC_SOLANA },
  [PROGRAMS.stake]: { name: "Stake Program", kind: "system", source: SRC_SOLANA },
  [PROGRAMS.vote]: { name: "Vote Program", kind: "system", source: SRC_SOLANA },
  [PROGRAMS.addressLookupTable]: { name: "Address Lookup Table Program", kind: "system", source: SRC_SOLANA },
  [PROGRAMS.metaplexMetadata]: { name: "Metaplex Token Metadata", kind: "program", source: "Metaplex documentation" },

  // Exchanges, routers and liquidity programs
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: { name: "Jupiter Aggregator v6", kind: "dex", source: "Jupiter documentation" },
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": { name: "Raydium AMM v4", kind: "dex", source: "Raydium documentation" },
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: { name: "Raydium Concentrated Liquidity", kind: "dex", source: "Raydium documentation" },
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: { name: "Raydium CPMM", kind: "dex", source: "Raydium documentation" },
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: { name: "Orca Whirlpools", kind: "dex", source: "Orca documentation" },
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: { name: "Meteora DLMM", kind: "dex", source: "Meteora documentation" },
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: { name: "Meteora Dynamic AMM", kind: "dex", source: "Meteora documentation" },
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: { name: "Meteora DAMM v2", kind: "dex", source: "Meteora documentation" },
  dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN: { name: "Meteora Dynamic Bonding Curve", kind: "dex", source: "Meteora documentation" },
  LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj: { name: "Raydium LaunchLab", kind: "dex", source: "Raydium documentation" },
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": { name: "pump.fun", kind: "dex", source: "pump.fun documentation" },
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: { name: "PumpSwap AMM", kind: "dex", source: "pump.fun documentation" },

  // Launchpads that sell through another program's curve
  FuLFQxK2mSwArxUsdw3VyPnwdJZ6ytvBzYx4dkAVTbaS: { name: "bond.rip", kind: "program", source: "bond.rip documentation" },

  // Lock and vesting programs
  strmRqUCoQUgGUan5YhzUZa6KqdzwX5L6FpUxfmKg5m: { name: "Streamflow", kind: "lock", source: "Streamflow documentation" },
  LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn: { name: "Jupiter Lock", kind: "lock", source: "Jupiter documentation" },

  // Addresses that hold the tokens of many pools, curves or creators at once
  "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1": shared("Raydium AMM v4 pools", "Raydium AMM v4", "amm authority"),
  GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL: shared("Raydium CPMM pools", "Raydium CPMM", "vault_and_lp_mint_auth_seed"),
  WLHv2UAZm6z4KyaaELi5pjdbJh6RESMva1Rnn8pJVVh: shared("Raydium LaunchLab curves", "Raydium LaunchLab", "vault_auth_seed"),
  "9sHpTfmVpCfP2zexRNK6j38NBchMv1RWpdXPK5NEcZan": shared("Raydium LaunchLab creator fees", "Raydium LaunchLab", "creator_fee_vault_auth_seed"),
  "56XVRVAsgWv6ADaxzoNnbL38LMoWKM5WiSAhrAWUbd2p": shared("Raydium LaunchLab platform fees", "Raydium LaunchLab", "platform_fee_vault_auth_seed"),
  FhVo3mqL8PW5pH5U2CN4XE33DokiyZnUwuGpH2hmHLuM: shared("Meteora curves", "Meteora Dynamic Bonding Curve", "pool_authority"),
  HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC: shared("Meteora DAMM v2 pools", "Meteora DAMM v2", "pool_authority"),
  DVadcWUfC4M55qea7Zfev2zHCnNrWbXsLBt7Ptbx95h4: shared("bond.rip collector", "bond.rip", "collector"),
  "2m6HpBHqfc4nAqe9LXDCVeHdAJke1ysSCsaLKK4dGxe1": shared("bond.rip buyback", "bond.rip", "buyback"),

  // Mints
  So11111111111111111111111111111111111111112: { name: "Wrapped SOL", kind: "mint", source: SRC_SOLANA },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { name: "USDC", kind: "mint", source: "Circle" },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { name: "USDT", kind: "mint", source: "Tether" },
  USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB: { name: "USD1", kind: "mint", source: "Name written into the mint" },
};

/** Programs whose presence marks a transaction as an exchange or liquidity interaction. */
export const DEX_PROGRAMS = new Set(
  Object.entries(LABELS)
    .filter(([, l]) => l.kind === "dex")
    .map(([a]) => a),
);

export const LOCK_PROGRAMS = new Set(
  Object.entries(LABELS)
    .filter(([, l]) => l.kind === "lock")
    .map(([a]) => a),
);

/** Programs that carry no meaning for classification. */
export const NEUTRAL_PROGRAMS = new Set<string>([
  PROGRAMS.system,
  PROGRAMS.token,
  PROGRAMS.token2022,
  PROGRAMS.associatedToken,
  PROGRAMS.computeBudget,
  PROGRAMS.memo,
  PROGRAMS.memoV1,
  PROGRAMS.addressLookupTable,
]);

const extra = new Map<string, KnownLabel>();

/** Registers further labels, such as those of published treasury wallets. */
export function registerLabels(entries: Record<string, KnownLabel>) {
  for (const [address, label] of Object.entries(entries)) extra.set(address, label);
}

export function labelFor(address: string | null | undefined): KnownLabel | undefined {
  if (!address) return undefined;
  return LABELS[address] ?? extra.get(address);
}

export function allBuiltInLabels(): Record<string, KnownLabel> {
  return { ...LABELS };
}
