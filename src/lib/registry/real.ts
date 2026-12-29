import { detectInput, isSolanaAddress } from "@/lib/solana/validate";
import { AGATE_TOKEN, agateMint } from "./agate";

/** The answer to "is this the real $AGATE?". "unclear" means that what was pasted cannot be compared. */
export interface RealAnswer {
  is: "yes" | "no" | "unclear";
  title: string;
  text: string;
}

const symbol = `$${AGATE_TOKEN.symbol}`;
const unclear = (text: string): RealAnswer => ({ is: "unclear", title: "Nothing to compare yet.", text });

/** Every address in a pasted link, each once. A swap names two tokens, and a link made to deceive can name any. */
function addressesIn(link: string): string[] {
  return [...new Set(link.split(/[^1-9A-HJ-NP-Za-km-z]+/).filter(isSolanaAddress))];
}

/**
 * Compares what someone pasted with the one address Agate has published. Only a whole match is a yes.
 * Null for an empty field.
 */
export function isReal(raw: string, mint: string | null = agateMint()): RealAnswer | null {
  const pasted = raw.trim();
  if (!pasted) return null;
  // A link needs no "https://" in front to be one.
  const link = /^\S*[/?#]\S*$/.test(pasted);
  const found = link ? addressesIn(pasted) : [];
  if (link && !found.length) return unclear("There is no Solana address in this link. Open it, copy the contract address and paste that.");
  if (mint && found.length > 1) return unclear("This link names more than one address. Paste only the contract address you want to check.");

  let address = found[0];
  if (!link) {
    const input = detectInput(pasted);
    if (input.kind === "signature") return unclear("This is a transaction, not a token. Paste the contract address.");
    if (input.kind === "name") return unclear("Anyone can use a name. Paste the contract address.");
    if (input.kind !== "address") return unclear("This is not a Solana address. Copy all of it and paste it again.");
    address = input.value;
  }

  if (!mint) return { is: "no", title: `No. ${symbol} has not launched.`, text: "No address is the real one yet. At launch it is published on this page first." };
  if (address !== mint) {
    return {
      is: "no",
      title: `No, this is not ${symbol}.`,
      text: link ? "The address in this link is not the published one. A chart can name its trading pool instead, so compare the contract address." : "It is not the address Agate has published, whatever name it carries.",
    };
  }
  return link
    ? { is: "yes", title: `Yes, this link names the real ${symbol}.`, text: "The address matches in every character. That says nothing about the site the link leads to." }
    : { is: "yes", title: `Yes, this is the real ${symbol}.`, text: "It matches the published address in every character." };
}
