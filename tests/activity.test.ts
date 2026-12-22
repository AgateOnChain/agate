import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getActivity } from "@/lib/solana/fetch";
import { RpcError } from "@/lib/solana/rpc";

/**
 * What a page of an address's history says it read when the provider answers only part of what was asked.
 * The provider is a stand-in for `rpc`: every answer below is written here and nothing leaves the machine.
 */

type Handler = (params: unknown[]) => unknown;
let answers: Record<string, Handler>;

vi.mock("@/lib/solana/rpc", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/solana/rpc")>();
  return {
    ...real,
    rpc: async (method: string, params: unknown[]) => {
      const handler = answers[method];
      if (!handler) throw new Error(`The test did not expect a call to ${method}.`);
      return handler(params);
    },
  };
});

// Addresses from the recorded lock transaction. Only their shape matters here.
const WALLET = "6WhSJapvuhmrpG3ZF1aR5kebBWGHfRBDxNnDUpHToDip";
const ACCOUNT_A = "6cao71zc1g4Bw1G2jrc9fie92yHL3Y4JvF2TXTHsWdBF";
const ACCOUNT_B = "Gjwxmz8M83WZdKH2Z3R2hxrek5UK76oKJXcy3VeZh7aE";
const MINT_A = "DhWU397D9j8BeBhVudrQr5cmJX2VMHABW1gXG6dbT6GH";
const MINT_B = "BCTeiaPTa5hGw2UB8Cb54zTvApqkJknuYDhUQ1nfzu7x";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

const tokenAccount = (pubkey: string, mint: string, amount: string) => ({
  pubkey,
  account: { data: { parsed: { info: { mint, owner: WALLET, tokenAmount: { amount, decimals: 6 } } } } },
});
/** The wallet holds two token accounts with a balance, both under the classic token program. */
const holdings: Handler = ([, filter]) => ({
  value: (filter as { programId: string }).programId === TOKEN_PROGRAM ? [tokenAccount(ACCOUNT_A, MINT_A, "9"), tokenAccount(ACCOUNT_B, MINT_B, "5")] : [],
});
const limited = () => new RpcError("PROVIDER_LIMIT", "The provider is limiting requests.", 5);

const recorded = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/sol-transfer.json", import.meta.url)), "utf8"));
/** Five signature rows, newest first, ending at `oldestSlot`. */
const rows = (prefix: string, oldestSlot: number) =>
  [4, 3, 2, 1, 0].map((n, i) => ({ signature: `${prefix}-${i + 1}`, slot: oldestSlot + n, blockTime: 1_797_500_000 + oldestSlot + n, err: null }));

beforeEach(() => {
  answers = {
    getTokenAccountsByOwner: holdings,
    getSignaturesForAddress: () => [],
    // Any signature is answered with the same recorded transfer. Which transaction it is does not matter here.
    getTransaction: () => recorded,
    getMultipleAccounts: ([list]) => ({ value: (list as string[]).map(() => null) }),
  };
});

describe("the first page of a wallet's history", () => {
  it("counts every token account whose history the provider returned", async () => {
    const page = await getActivity(WALLET, { kind: "wallet" });
    expect(page.coverage).toMatchObject({ scanned: 3, tokenAccounts: 2, tokenAccountsScanned: 2, tokenAccountsListed: true });
  });

  it("does not count a token account whose history the provider refused", async () => {
    answers.getSignaturesForAddress = ([address]) => {
      if (address === ACCOUNT_A) throw limited();
      return [];
    };
    const page = await getActivity(WALLET, { kind: "wallet" });
    expect(page.coverage).toMatchObject({ scanned: 2, tokenAccounts: 2, tokenAccountsScanned: 1, tokenAccountsListed: true });
  });

  it("says so when the token accounts could not be listed at all", async () => {
    answers.getTokenAccountsByOwner = () => {
      throw limited();
    };
    const page = await getActivity(WALLET, { kind: "wallet" });
    expect(page.coverage).toMatchObject({ scanned: 1, tokenAccounts: 0, tokenAccountsScanned: 0, tokenAccountsListed: false });
  });

  it("fails when the history of the address itself is refused", async () => {
    answers.getSignaturesForAddress = ([address]) => {
      if (address === WALLET) throw limited();
      return [];
    };
    await expect(getActivity(WALLET, { kind: "wallet" })).rejects.toMatchObject({ code: "PROVIDER_LIMIT" });
  });

  it("lists no token accounts for an address that is not a wallet", async () => {
    answers.getTokenAccountsByOwner = () => {
      throw new Error("A token account has no token accounts to list.");
    };
    const page = await getActivity(ACCOUNT_A, { kind: "token-account" });
    expect(page.coverage).toMatchObject({ scanned: 1, tokenAccounts: 0, tokenAccountsScanned: 0, tokenAccountsListed: true });
  });
});

describe("an older page", () => {
  /** The wallet's own five newest transactions fill the first page. Token account A holds five older ones. */
  const history = (failing: () => boolean): Handler => ([address, config]) => {
    const before = (config as { before?: string }).before;
    if (address === WALLET) return before ? [] : rows("wallet", 96);
    if (address === ACCOUNT_A) {
      if (failing()) throw limited();
      return before ? [] : rows("account-a", 91);
    }
    return [];
  };

  it("fails as a whole when one of its sources is refused, and loses nothing once the provider answers again", async () => {
    let refuse = false;
    answers.getSignaturesForAddress = history(() => refuse);

    const first = await getActivity(WALLET, { kind: "wallet", limit: 5 });
    expect(first.txs.map((t) => t.sig)).toEqual(["wallet-1", "wallet-2", "wallet-3", "wallet-4", "wallet-5"]);
    expect(first.cursor).not.toBeNull();

    // A page that skipped token account A here would end the history without its five transactions,
    // inside a stretch the reader was told is loaded.
    refuse = true;
    await expect(getActivity(WALLET, { kind: "wallet", limit: 5, cursor: first.cursor! })).rejects.toMatchObject({ code: "PROVIDER_LIMIT" });

    refuse = false;
    const older = await getActivity(WALLET, { kind: "wallet", limit: 5, cursor: first.cursor! });
    expect(older.txs.map((t) => t.sig)).toEqual(["account-a-1", "account-a-2", "account-a-3", "account-a-4", "account-a-5"]);
  });
});
