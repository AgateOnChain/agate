/**
 * The exchanges whose pools Agate can calculate with, and how each names a pool's two mints and the two accounts
 * that hold them. Shared with the browser, which has to know whether an exchange among the largest accounts was read.
 */

export const PUMPSWAP_PROGRAM = "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA";
export const CPMM_PROGRAM = "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C";
export const AMM_V4_PROGRAM = "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8";
export const CLMM_PROGRAM = "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK";
export const WHIRLPOOL_PROGRAM = "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc";
export const DLMM_PROGRAM = "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo";
export const DAMM_PROGRAM = "cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG";

/** Each signs for the tokens of every pool of its program. */
export const CPMM_AUTHORITY = "GpMZbSM2GgvTKHJirzeGfMFoaZ8UR2X7F4v8vHTvxFbL";
export const AMM_V4_AUTHORITY = "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1";
export const DAMM_AUTHORITY = "HLnpSz9h2S4hiLQ43rnSD9XkcUThA7B8hQMKmDaiTLcC";

/** Places in the account of a pool: of its mints, and of the accounts that hold them, in the same order. */
export interface Places {
  program: string;
  /** The size of the account, where all pools of the program have the same. */
  size: number | null;
  mints: [number, number];
  vaults: [number, number];
}

export const POOLS: Places[] = [
  { program: PUMPSWAP_PROGRAM, size: null, mints: [43, 75], vaults: [139, 171] },
  { program: CPMM_PROGRAM, size: 637, mints: [168, 200], vaults: [72, 104] },
  { program: AMM_V4_PROGRAM, size: 752, mints: [400, 432], vaults: [336, 368] },
  { program: CLMM_PROGRAM, size: 1544, mints: [73, 105], vaults: [137, 169] },
  { program: WHIRLPOOL_PROGRAM, size: 653, mints: [101, 181], vaults: [133, 213] },
  { program: DLMM_PROGRAM, size: 904, mints: [88, 120], vaults: [152, 184] },
  { program: DAMM_PROGRAM, size: 1112, mints: [168, 200], vaults: [232, 264] },
];

const READ = new Set([...POOLS.map((p) => p.program), CPMM_AUTHORITY, AMM_V4_AUTHORITY, DAMM_AUTHORITY]);
/** Whether the pools of this program, or those this address signs for, were all looked through. */
export const isReadExchange = (address: string | null | undefined): boolean => !!address && READ.has(address);
