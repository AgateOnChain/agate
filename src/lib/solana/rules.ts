import { formatUnits } from "./format";
import type { MintRule } from "./types";
import { isSolanaAddress } from "./validate";

/**
 * What a token's mint account allows, in plain words.
 *
 * Everything here is read from the mint account itself: the two authorities
 * every token has, and the Token-2022 extensions. The list states what each
 * power is and who holds it. It does not rate the token: several of these
 * powers are kept on purpose, by regulated stablecoins for example.
 */

export interface RawExtension {
  extension: string;
  state?: Record<string, unknown> | null;
}

export interface RawMint {
  decimals: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  extensions: RawExtension[];
}

const address = (v: unknown): string | null => (typeof v === "string" && isSolanaAddress(v) ? v : null);
const count = (v: unknown): bigint | null => {
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
  if (typeof v === "string" && /^\d{1,30}$/.test(v)) return BigInt(v);
  return null;
};
const holders = (...list: [string, string | null][]): MintRule["holders"] => list.filter((h): h is [string, string] => h[1] !== null).map(([role, a]) => ({ role, address: a }));

/** Basis points as a percentage, exact: 125 becomes "1.25%". */
export function basisPoints(bps: bigint): string {
  const whole = bps / BigInt(100);
  const frac = (bps % BigInt(100)).toString().padStart(2, "0").replace(/0+$/, "");
  return `${whole}${frac ? "." + frac : ""}%`;
}

interface Fee {
  epoch: bigint;
  bps: bigint;
  max: bigint;
}

function fee(v: unknown): Fee | null {
  if (!v || typeof v !== "object") return null;
  const f = v as Record<string, unknown>;
  const epoch = count(f.epoch);
  const bps = count(f.transferFeeBasisPoints);
  const max = count(f.maximumFee);
  return epoch === null || bps === null || max === null ? null : { epoch, bps, max };
}

function feeText(f: Fee, decimals: number): string {
  if (f.bps === BigInt(0)) return "0%";
  return `${basisPoints(f.bps)} of each transfer, at most ${formatUnits(f.max, decimals)} tokens`;
}

/** Extensions that only store metadata or grouping information. */
const STRUCTURAL = new Set(["metadataPointer", "groupPointer", "groupMemberPointer", "tokenGroup", "tokenGroupMember", "confidentialTransferFeeConfig"]);

export function mintRules(mint: RawMint): MintRule[] {
  const rules: MintRule[] = [];
  const ext = new Map<string, Record<string, unknown>>();
  for (const e of mint.extensions) if (e && typeof e.extension === "string") ext.set(e.extension, e.state && typeof e.state === "object" ? e.state : {});

  const mintAuthority = address(mint.mintAuthority);
  rules.push(
    mintAuthority
      ? {
          key: "mint",
          title: "New tokens can be created",
          state: "open",
          answer: "Yes",
          text: "The mint authority can create new tokens at any time, which increases the total supply.",
          holders: holders(["Mint authority", mintAuthority]),
        }
      : {
          key: "mint",
          title: "New tokens can be created",
          state: "closed",
          answer: "No",
          text: "The mint authority is removed. No new tokens can be created, so the total supply can only go down through burns.",
          holders: [],
        },
  );

  const freezeAuthority = address(mint.freezeAuthority);
  rules.push(
    freezeAuthority
      ? {
          key: "freeze",
          title: "Token accounts can be frozen",
          state: "open",
          answer: "Yes",
          text: "The freeze authority can freeze any account that holds this token. A frozen account cannot send or receive it until it is thawed.",
          holders: holders(["Freeze authority", freezeAuthority]),
        }
      : {
          key: "freeze",
          title: "Token accounts can be frozen",
          state: "closed",
          answer: "No",
          text: "There is no freeze authority. No account holding this token can be frozen.",
          holders: [],
        },
  );

  const delegate = ext.get("permanentDelegate");
  if (delegate) {
    const who = address(delegate.delegate);
    rules.push(
      who
        ? {
            key: "permanentDelegate",
            title: "Tokens can be moved without the holder",
            state: "open",
            answer: "Yes",
            text: "A permanent delegate can transfer or burn this token from any account, without the holder signing.",
            holders: holders(["Permanent delegate", who]),
          }
        : {
            key: "permanentDelegate",
            title: "Tokens can be moved without the holder",
            state: "closed",
            answer: "No",
            text: "The permanent delegate extension is present, but no delegate is set.",
            holders: [],
          },
    );
  }

  const feeConfig = ext.get("transferFeeConfig");
  if (feeConfig) {
    const older = fee(feeConfig.olderTransferFee);
    const newer = fee(feeConfig.newerTransferFee);
    const authority = address(feeConfig.transferFeeConfigAuthority);
    const withdraw = address(feeConfig.withdrawWithheldAuthority);
    const charged = (older?.bps ?? BigInt(0)) > BigInt(0) || (newer?.bps ?? BigInt(0)) > BigInt(0);
    let answer = "Not readable";
    if (older && newer) {
      const same = older.bps === newer.bps && older.max === newer.max;
      answer = same ? feeText(newer, mint.decimals) : `${feeText(older, mint.decimals)} before epoch ${newer.epoch}, ${feeText(newer, mint.decimals)} from then on`;
    }
    rules.push({
      key: "transferFee",
      title: "Transfers pay a fee",
      state: charged || authority ? "open" : "closed",
      answer,
      text: `${charged ? "Part of every transfer is withheld as a fee. It stays in the recipient's token account until it is collected." : "No fee is charged at present."} ${
        authority ? "The fee can be changed." : "The fee can no longer be changed."
      }`,
      holders: holders(["Can change the fee", authority], ["Can collect withheld fees", withdraw]),
    });
  }

  const hook = ext.get("transferHook");
  if (hook) {
    const program = address(hook.programId);
    const authority = address(hook.authority);
    rules.push({
      key: "transferHook",
      title: "Transfers run an extra program",
      state: program || authority ? "open" : "closed",
      answer: program ? "Yes" : authority ? "Not at present" : "No",
      text: program
        ? "Every transfer of this token also calls this program. The program can make a transfer fail."
        : authority
          ? "No hook program is set. The hook authority can set one, and every transfer would then call it."
          : "The transfer hook extension is present, but no program and no authority are set.",
      holders: holders(["Hook program", program], ["Can change the program", authority]),
    });
  }

  const initial = ext.get("defaultAccountState");
  if (initial) {
    const frozen = initial.accountState === "frozen";
    rules.push({
      key: "defaultAccountState",
      title: "New accounts start frozen",
      state: frozen ? "open" : "closed",
      answer: frozen ? "Yes" : "No",
      text: frozen ? "A new token account for this token is frozen until the freeze authority thaws it. Until then it cannot send or receive." : "New token accounts can be used right away.",
      holders: [],
    });
  }

  if (ext.has("nonTransferable")) {
    rules.push({
      key: "nonTransferable",
      title: "The token cannot be transferred",
      state: "open",
      answer: "Yes",
      text: "Holders cannot send this token to another wallet. It can only be burned.",
      holders: [],
    });
  }

  const pausable = ext.get("pausableConfig");
  if (pausable) {
    const authority = address(pausable.authority);
    const paused = pausable.paused === true;
    rules.push({
      key: "pausable",
      title: "All activity can be paused",
      state: authority || paused ? "open" : "closed",
      answer: paused ? "Paused now" : authority ? "Yes" : "No",
      text: authority
        ? "The pause authority can stop every transfer, mint and burn of this token until it resumes them."
        : paused
          ? "The token is paused and no authority is set that could resume it."
          : "The pausable extension is present, but no authority is set.",
      holders: holders(["Pause authority", authority]),
    });
  }

  const metadata = ext.get("tokenMetadata");
  if (metadata) {
    const authority = address(metadata.updateAuthority);
    rules.push({
      key: "metadata",
      title: "Name and symbol can be changed",
      state: authority ? "note" : "closed",
      answer: authority ? "Yes" : "No",
      text: authority ? "The update authority can change the name, symbol and image link stored with the token." : "The name and symbol stored with the token can no longer be changed.",
      holders: holders(["Update authority", authority]),
    });
  }

  const close = ext.get("mintCloseAuthority");
  if (close) {
    const authority = address(close.closeAuthority);
    rules.push({
      key: "mintClose",
      title: "The mint account can be closed",
      state: authority ? "note" : "closed",
      answer: authority ? "Only when the supply is zero" : "No",
      text: authority ? "The close authority can close the mint account, but only once every token has been burned." : "No close authority is set.",
      holders: holders(["Close authority", authority]),
    });
  }

  const confidential = ext.get("confidentialTransferMint");
  if (confidential) {
    rules.push({
      key: "confidential",
      title: "Amounts can be hidden",
      state: "note",
      answer: "Opt-in",
      text: `Holders can choose transfers that hide the amount. Agate cannot read the amounts of such transfers.${
        typeof confidential.auditorElgamalPubkey === "string" && confidential.auditorElgamalPubkey ? " An auditor key that can read them is configured." : ""
      }`,
      holders: holders(["Confidential transfer authority", address(confidential.authority)]),
    });
  }

  const interest = ext.get("interestBearingConfig");
  if (interest) {
    const rate = typeof interest.currentRate === "number" && Number.isSafeInteger(interest.currentRate) ? interest.currentRate : null;
    rules.push({
      key: "interest",
      title: "Displayed balances earn interest",
      state: "note",
      answer: rate === null ? "Yes" : `${rate < 0 ? "-" : ""}${basisPoints(BigInt(Math.abs(rate)))} a year`,
      text: "Wallets display a balance that changes with an interest rate. The number of tokens on chain does not change, and Agate shows on-chain amounts.",
      holders: holders(["Can change the rate", address(interest.rateAuthority)]),
    });
  }

  const scaled = ext.get("scaledUiAmountConfig");
  if (scaled) {
    const multiplier = typeof scaled.multiplier === "string" && /^\d+(\.\d+)?$/.test(scaled.multiplier) ? scaled.multiplier : null;
    rules.push({
      key: "scaled",
      title: "Displayed balances use a multiplier",
      state: "note",
      answer: multiplier ? `Times ${multiplier}` : "Yes",
      text: "Wallets display the on-chain amount multiplied by a factor. Agate shows on-chain amounts.",
      holders: holders(["Can change the multiplier", address(scaled.authority)]),
    });
  }

  const handled = new Set(["permanentDelegate", "transferFeeConfig", "transferHook", "defaultAccountState", "nonTransferable", "pausableConfig", "tokenMetadata", "mintCloseAuthority", "confidentialTransferMint", "interestBearingConfig", "scaledUiAmountConfig"]);
  const structural: string[] = [];
  const unknown: string[] = [];
  for (const name of ext.keys()) {
    if (handled.has(name)) continue;
    (STRUCTURAL.has(name) ? structural : unknown).push(name.replace(/[^A-Za-z0-9]/g, "").slice(0, 40));
  }
  if (unknown.length) {
    rules.push({
      key: "unknown",
      title: "Extensions Agate does not interpret",
      state: "note",
      answer: unknown.join(", "),
      text: "These extensions are present on the mint. Agate does not know what they allow, so it says nothing about them.",
      holders: [],
    });
  }
  if (structural.length) {
    rules.push({
      key: "structural",
      title: "Other extensions",
      state: "note",
      answer: structural.join(", "),
      text: "These store where the token's metadata lives, how it is grouped, or settings that belong to a rule above.",
      holders: [],
    });
  }

  return rules;
}
