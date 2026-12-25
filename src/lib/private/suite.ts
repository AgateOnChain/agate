import { AEAD_AES_128_GCM, CipherSuite, KDF_HKDF_SHA256, KEM_DHKEM_P256_HKDF_SHA256 } from "hpke";

/**
 * The one set of algorithms both ends use, out of those Oblivious HTTP (RFC 9458) allows.
 * All of them are part of every current browser, so no cryptography is written here.
 */
export const suite = () => new CipherSuite(KEM_DHKEM_P256_HKDF_SHA256, KDF_HKDF_SHA256, AEAD_AES_128_GCM);

/** What a sealed question and a sealed answer are called on the wire. */
export const QUESTION_TYPE = "message/ohttp-req";
export const ANSWER_TYPE = "message/ohttp-res";

/** The address inside the envelope. It is never looked up anywhere: only the path in the body counts. */
export const INSIDE = "https://partner.invalid/look";

export const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));
export const fromBase64 = (text: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** A short form of the partner's public key that two people can compare by eye. */
export async function fingerprint(publicKey: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", fromBase64(publicKey)));
  return [...hash.slice(0, 10)].map((b) => b.toString(16).padStart(2, "0")).join("").replace(/(.{4})(?=.)/g, "$1 ");
}
