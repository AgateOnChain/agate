/**
 * Finds the largest token accounts in a node's list of all of them.
 *
 * The answer to such a request can be more than a hundred megabytes long, so it is
 * read while it arrives: every account is looked at once, and only the largest are
 * kept. A list that breaks off before its end is an error, never a shorter list,
 * because the largest account could have been in the part that is missing.
 */

export interface LargestRow {
  address: string;
  /** Base units, as text. */
  amount: string;
}

export interface ScanResult {
  /** The largest accounts that hold something, largest first. */
  largest: LargestRow[];
  /** Accounts that hold something. */
  holding: number;
  /** All accounts of the mint, the empty ones included. */
  accounts: number;
}

/** The answer ended before the list did. */
export class ScanCut extends Error {
  constructor() {
    super("The list of accounts broke off before its end.");
    this.name = "ScanCut";
  }
}

/** The list has more accounts than this host may read. */
export class ScanTooLong extends Error {
  constructor() {
    super("The list of accounts is longer than the limit.");
    this.name = "ScanTooLong";
  }
}

const [OPEN, CLOSE, LIST, LIST_END, COMMA, QUOTE] = [..."{}[],\""].map((c) => c.charCodeAt(0));
/** Eight bytes in base64 are eleven letters and a sign that fills up. */
const LETTERS = 11;

/** What each letter of base64 stands for, by its character code. */
const SIX_BITS = new Uint8Array(256);
[..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].forEach((c, i) => (SIX_BITS[c.charCodeAt(0)] = i));

const read = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/**
 * A list can hold millions of accounts, and some hosts of the partner give a question two seconds of computing.
 * Almost no account is therefore taken apart. Its balance is compared where it stands among the bytes, and only
 * an account that belongs to the largest so far is parsed.
 *
 * Two things about every account make that safe: the bracket of its data is the first one in it, and a brace
 * after a comma stands nowhere but between two accounts. Neither can be part of an address, base64 or a number.
 */
export class AccountScan {
  /** What has arrived and is not dealt with yet: the start of an account, or what came before the list. */
  private rest: Uint8Array = new Uint8Array(0);
  private inList = false;
  private top: { address: string; amount: bigint }[] = [];
  /** The upper and the lower half of the smallest balance that is kept, once all places are taken. */
  private bar: [number, number] | null = null;
  private holding = 0;
  private accounts = 0;
  /** How far the data stood from the start of the last account, and the next account from its data. Tried first. */
  private toData = 0;
  private toNext = 0;

  constructor(
    private keep: number,
    private most = Infinity,
  ) {}

  push(piece: Uint8Array) {
    let bytes = piece;
    if (this.rest.length > 0) {
      bytes = new Uint8Array(this.rest.length + piece.length);
      bytes.set(this.rest);
      bytes.set(piece, this.rest.length);
    }
    let from = 0;
    if (!this.inList) {
      const start = /"result"\s*:\s*\[\s*(?=\S)/.exec(read(bytes.subarray(0, 1_000)));
      if (!start) {
        this.rest = bytes;
        return;
      }
      this.inList = true;
      from = start.index + start[0].length;
    }
    // An account is complete once the next one begins. The last one is left for `end`.
    while (bytes[from] === OPEN) {
      const data = this.dataOf(bytes, from);
      if (data < 0) break;
      const next = this.after(bytes, data);
      if (next < 0) break;
      this.take(bytes, from, data, next - 1);
      from = next;
    }
    this.rest = bytes.slice(from);
    if (this.accounts > this.most) throw new ScanTooLong();
  }

  /** What the node said instead of a list, once everything has arrived. */
  refusal(): { code: number; message: string } | null {
    if (this.inList) return null;
    try {
      const { error } = JSON.parse(read(this.rest)) as { error?: { code: number; message: string } };
      return error ? { code: error.code, message: String(error.message) } : null;
    } catch {
      return null;
    }
  }

  end(): ScanResult {
    let at = 0;
    if (this.inList && this.rest[0] === OPEN) {
      // Counting braces finds where the last account ends.
      for (let depth = 0; at < this.rest.length; ) {
        const c = this.rest[at++];
        if (c === OPEN) depth += 1;
        else if (c === CLOSE && --depth === 0) break;
      }
      const data = this.dataOf(this.rest, 0);
      if (data < 0 || this.rest[at] !== LIST_END) throw new ScanCut();
      this.take(this.rest, 0, data, at);
    }
    if (!this.inList || this.rest[at] !== LIST_END) throw new ScanCut();
    this.rest = this.rest.slice(at);
    return { largest: this.top.map((t) => ({ address: t.address, amount: t.amount.toString() })), holding: this.holding, accounts: this.accounts };
  }

  /** Where the balance of the account at `from` begins, or -1 when it has not arrived yet. */
  private dataOf(bytes: Uint8Array, from: number): number {
    let at = from + this.toData;
    if (this.toData === 0 || bytes[at] !== LIST) at = bytes.indexOf(LIST, from);
    if (at < 0 || at + 2 + LETTERS >= bytes.length) return -1;
    this.toData = at - from;
    return at + 2;
  }

  /** Where the account after the one with this data begins, or -1 when it has not arrived yet. */
  private after(bytes: Uint8Array, data: number): number {
    let at = data + this.toNext;
    if (this.toNext === 0 || bytes[at] !== OPEN || bytes[at - 1] !== COMMA) {
      at = bytes.indexOf(OPEN, data);
      while (at > 0 && bytes[at - 1] !== COMMA) at = bytes.indexOf(OPEN, at + 1);
      if (at < 0) return -1;
      this.toNext = at - data;
    }
    return at;
  }

  /** Looks at the account between two places. Its balance stands at `data`. */
  private take(bytes: Uint8Array, from: number, data: number, to: number) {
    if (bytes[data - 1] !== QUOTE || bytes[data + LETTERS + 1] !== QUOTE) throw new ScanCut();
    this.accounts += 1;
    const s = (i: number) => SIX_BITS[bytes[data + i]];
    const lower = ((s(0) << 2) | (s(1) >> 4)) + (((s(1) & 15) << 4) | (s(2) >> 2)) * 0x100 + (((s(2) & 3) << 6) | s(3)) * 0x10000 + ((s(4) << 2) | (s(5) >> 4)) * 0x1000000;
    const upper = (((s(5) & 15) << 4) | (s(6) >> 2)) + (((s(6) & 3) << 6) | s(7)) * 0x100 + ((s(8) << 2) | (s(9) >> 4)) * 0x10000 + (((s(9) & 15) << 4) | (s(10) >> 2)) * 0x1000000;
    if (upper === 0 && lower === 0) return;
    this.holding += 1;
    if (this.bar && (upper < this.bar[0] || (upper === this.bar[0] && lower <= this.bar[1]))) return;

    const amount = (BigInt(upper) << BigInt(32)) + BigInt(lower);
    const { pubkey } = JSON.parse(read(bytes.subarray(from, to))) as { pubkey: string };
    const top = this.top;
    let place = top.length;
    while (place > 0 && top[place - 1].amount < amount) place -= 1;
    top.splice(place, 0, { address: pubkey, amount });
    if (top.length > this.keep) top.pop();
    if (top.length === this.keep) {
      const least = top[top.length - 1].amount;
      this.bar = [Number(least >> BigInt(32)), Number(least & BigInt(0xffffffff))];
    }
  }
}
