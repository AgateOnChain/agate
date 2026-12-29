import { isAddress, isSignature } from "@solana/kit";

export type InputKind = "address" | "signature" | "name" | "empty" | "invalid";

export interface DetectedInput {
  kind: InputKind;
  /** Cleaned value: the address or signature, or the lowercased search text. */
  value: string;
  /** Plain-language reason when the input cannot be used. */
  reason?: string;
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

/**
 * Works out what the user pasted. Explorer links are accepted too, because
 * people copy those more often than bare addresses.
 */
export function detectInput(raw: string): DetectedInput {
  let s = raw.trim();
  if (!s) return { kind: "empty", value: "" };

  // Pull the id out of a pasted link: an explorer, a launchpad, a chart. Sites name the path before it differently
  // and some put a referral in front, so the first part of the path or query that is an address or a signature counts.
  const url = s.match(/^https?:\/\/[^\s/?#]+([^\s]*)$/i);
  if (url) {
    const id = url[1].split(/[^1-9A-HJ-NP-Za-km-z]+/).find((part) => isSolanaAddress(part) || isTxSignature(part));
    if (id) s = id;
  }
  s = s.replace(/^\$/, "");

  if (BASE58.test(s)) {
    if (s.length >= 32 && s.length <= 44) {
      if (isAddress(s)) return { kind: "address", value: s };
      return { kind: "invalid", value: s, reason: "This looks like an address, but it does not decode to 32 bytes." };
    }
    if (s.length >= 64 && s.length <= 90) {
      if (isSignature(s)) return { kind: "signature", value: s };
      return { kind: "invalid", value: s, reason: "This looks like a transaction signature, but it does not decode to 64 bytes." };
    }
  }

  if (/^0x[0-9a-fA-F]{40}$/.test(s)) {
    return { kind: "invalid", value: s, reason: "This is an EVM address. Agate reads Solana only." };
  }

  if (s.length > 64 || /[^\w .\-$]/.test(s)) {
    return { kind: "invalid", value: s, reason: "Paste a Solana address, a token mint or a transaction signature." };
  }

  return { kind: "name", value: s.toLowerCase() };
}

export function isSolanaAddress(s: string): boolean {
  return s.length >= 32 && s.length <= 44 && BASE58.test(s) && isAddress(s);
}

export function isTxSignature(s: string): boolean {
  return s.length >= 64 && s.length <= 90 && BASE58.test(s) && isSignature(s);
}
