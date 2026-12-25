import "server-only";
import { createHash } from "node:crypto";
import type { Chain } from "@/lib/play/api";
import { isSolanaAddress } from "@/lib/solana/validate";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BECH32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const sha256 = (b: Uint8Array) => createHash("sha256").update(b).digest();

/** Addresses that start with 1 or 3. The last four bytes are a checksum of the rest. */
function isBase58Bitcoin(s: string): boolean {
  if (!/^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(s)) return false;
  let n = BigInt(0);
  for (const c of s) n = n * BigInt(58) + BigInt(BASE58.indexOf(c));
  const hex = n.toString(16).padStart(50, "0");
  if (hex.length !== 50) return false;
  const bytes = Buffer.from(hex, "hex");
  return (bytes[0] === 0 || bytes[0] === 5) && sha256(sha256(bytes.subarray(0, 21))).subarray(0, 4).equals(bytes.subarray(21));
}

/** Addresses that start with bc1, as BIP 173 and BIP 350 define them. */
function isBech32Bitcoin(raw: string): boolean {
  const s = raw.toLowerCase();
  if ((raw !== s && raw !== raw.toUpperCase()) || !/^bc1[02-9ac-hj-np-z]{11,87}$/.test(s)) return false;
  const words = [...s.slice(3)].map((c) => BECH32.indexOf(c));
  let check = 1;
  for (const v of [3, 3, 0, 2, 3, ...words]) {
    const top = check >>> 25;
    check = ((check & 0x1ffffff) << 5) ^ v;
    [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3].forEach((g, i) => {
      if ((top >> i) & 1) check ^= g;
    });
  }
  const version = words[0];
  if (check >>> 0 !== (version === 0 ? 1 : 0x2bc830a3)) return false;
  const bits = (words.length - 7) * 5;
  const spare = bits % 8;
  if (spare > 4 || (words[words.length - 7] & ((1 << spare) - 1)) !== 0) return false;
  const size = (bits - spare) / 8;
  return version === 0 ? size === 20 || size === 32 : version === 1 && size === 32;
}

/** Which chain a payout address belongs to. Null when it is not a complete address. */
export function chainOf(address: string): Chain | null {
  if (isBech32Bitcoin(address) || isBase58Bitcoin(address)) return "Bitcoin";
  return isSolanaAddress(address) ? "Solana" : null;
}
