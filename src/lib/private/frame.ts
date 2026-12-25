/**
 * How a question and its answer are wrapped before they are encrypted.
 *
 * Encryption hides what is inside a message but not how long it is, and the length of an answer
 * could tell one wallet from another. So everything is filled up to one of a few fixed sizes first:
 * four bytes with the true length, the content, then zeros.
 */

/** The sizes a question can have, in bytes. Almost every one fits the first. */
export const QUESTION_SIZES = [512, 2048, 8192] as const;
/** The sizes an answer can have, in bytes, after it was compressed. */
export const ANSWER_SIZES = [4096, 16_384, 65_536, 262_144, 1_048_576] as const;

/** What encryption adds to a message, with room to spare. Used for the limits on what is accepted. */
export const OVERHEAD = 1024;

export class FrameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FrameError";
  }
}

export function pack(content: Uint8Array, sizes: readonly number[]): Uint8Array<ArrayBuffer> {
  const size = sizes.find((s) => s >= content.length + 4);
  if (!size) throw new FrameError("The message is too long.");
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, content.length);
  out.set(content, 4);
  return out;
}

export function unpack(framed: Uint8Array): Uint8Array<ArrayBuffer> {
  if (framed.length < 4) throw new FrameError("The message is cut off.");
  const length = new DataView(framed.buffer, framed.byteOffset, framed.byteLength).getUint32(0);
  if (length > framed.length - 4) throw new FrameError("The message is cut off.");
  return framed.slice(4, 4 + length);
}

const through = async (bytes: Uint8Array<ArrayBuffer>, by: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(by)).arrayBuffer());

export const squeeze = (bytes: Uint8Array<ArrayBuffer>) => through(bytes, new CompressionStream("gzip"));
export const unsqueeze = (bytes: Uint8Array<ArrayBuffer>) => through(bytes, new DecompressionStream("gzip"));

/** What the partner sends back inside the encryption: the answer of one data route. */
export interface Answer {
  status: number;
  body: unknown;
}
