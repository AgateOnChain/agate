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

interface RawRow {
  pubkey: string;
  /** The account's data was cut down to its balance: eight bytes, the lowest first. */
  account: { data: [string, string] };
}

const LIST_START = /"result"\s*:\s*\[/;
const OPEN = 123;
const CLOSE = 125;
const LIST_END = 93;
const ZERO = BigInt(0);

export class AccountScan {
  private text = "";
  private inList = false;
  private ended = false;
  /** Where in `text` reading goes on, where the current account starts, and how deep inside it that is. */
  private at = 0;
  private from = 0;
  private depth = 0;
  private top: { address: string; amount: bigint }[] = [];
  private holding = 0;
  private accounts = 0;

  constructor(private keep: number) {}

  push(piece: string) {
    if (this.ended) return;
    this.text += piece;
    if (!this.inList) {
      const start = LIST_START.exec(this.text);
      if (!start) return;
      this.inList = true;
      this.text = this.text.slice(start.index + start[0].length);
      this.at = 0;
    }
    const text = this.text;
    let i = this.at;
    // Addresses, base64 and numbers hold no braces, so counting them finds where an account ends.
    for (; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c === OPEN) {
        if (this.depth === 0) this.from = i;
        this.depth += 1;
      } else if (c === CLOSE) {
        this.depth -= 1;
        if (this.depth === 0) this.take(JSON.parse(text.slice(this.from, i + 1)) as RawRow);
      } else if (c === LIST_END && this.depth === 0) {
        this.ended = true;
        this.text = "";
        return;
      }
    }
    // Only the account that is still open is kept.
    const cut = this.depth > 0 ? this.from : i;
    this.text = text.slice(cut);
    this.at = i - cut;
    this.from = 0;
  }

  /** What the node said instead of a list, once everything has arrived. */
  refusal(): { code: number; message: string } | null {
    if (this.inList) return null;
    try {
      const { error } = JSON.parse(this.text) as { error?: { code: number; message: string } };
      return error ? { code: error.code, message: String(error.message) } : null;
    } catch {
      return null;
    }
  }

  end(): ScanResult {
    if (!this.ended) throw new ScanCut();
    return { largest: this.top.map((t) => ({ address: t.address, amount: t.amount.toString() })), holding: this.holding, accounts: this.accounts };
  }

  private take(row: RawRow) {
    this.accounts += 1;
    const amount = Buffer.from(row.account.data[0], "base64").readBigUInt64LE();
    if (amount === ZERO) return;
    this.holding += 1;
    const top = this.top;
    if (top.length === this.keep && amount <= top[top.length - 1].amount) return;
    let place = top.length;
    while (place > 0 && top[place - 1].amount < amount) place -= 1;
    top.splice(place, 0, { address: row.pubkey, amount });
    if (top.length > this.keep) top.pop();
  }
}
