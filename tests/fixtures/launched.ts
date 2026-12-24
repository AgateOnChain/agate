import type { Launch } from "@/lib/registry/agate";

/**
 * Agate as it will look once its token exists, for the tests of everything that waits for that day.
 *
 * Agate has no token and no wallets yet, so the addresses here are those of another public project
 * whose recorded transactions are in this folder. They stand in for Agate's in the tests only:
 * nothing on the site reads this file.
 */
const FEE = "HqUTDp1k1kp4cXJzi4xfobfE2dcbV8kH1PHefTGwWmfT";
const BUYER = "GcjEaR2uUEubZEGqW2WoqMg1AmbVuL5DnXmMeLsFLQo4";
const TEAM = "AZ8A7mXcfuTR9WenYaMiU8po67qEc3eURuE4Q1adNQy5";
const stated = { source: "tests/fixtures", basis: "project" as const };

export const LAUNCHED: Launch = {
  mint: "Gbu7JAKhTVtGyRryg8cYPiKNhonXpUqbrZuCDjfUpump",
  decimals: 6,
  tokenProgram: "token-2022",
  venue: "a venue",
  checkedOn: "2026-12-22",
  site: "https://example.com",
  wallets: [
    { address: FEE, role: "Fee wallet", provenance: stated },
    { address: BUYER, role: "Buyback wallet", provenance: stated },
    { address: TEAM, role: "Team", provenance: stated },
  ],
  statedPolicy: { text: "Fees are split when they are claimed.", provenance: stated },
  treasury: {
    income: FEE,
    statedSplit: [
      { label: "Buyback wallet", wallet: BUYER, percent: 40 },
      { label: "Team", wallet: TEAM, percent: 20 },
      { label: "Stays in the fee wallet", percent: 40 },
    ],
    statedBurn: { wallet: BUYER, percentOfReceipts: 20, text: "One fifth of what this wallet receives buys the token and burns it." },
    provenance: stated,
  },
};
