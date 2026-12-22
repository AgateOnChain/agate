import { formatUnits } from "@/lib/solana/format";
import { EXAMPLE_SUPPLY, exampleSteps, readSupply, type SupplyState } from "@/lib/supply/model";

/**
 * The supply example as the home page figure draws it: one square for every
 * thousandth of the created supply, and the text and numbers for each of its
 * four events. Every number comes out of `readSupply`, so the figure cannot
 * disagree with the model or its tests.
 */

export interface SupplyStep {
  key: "created" | "bought" | "burned" | "locked";
  label: string;
  title: string;
  text: string;
  ledger: { label: string; value: string; note?: string; tone?: "burn" | "held" }[];
  /** Labels under the enlarged squares, left to right, each spanning `span` of them. */
  groups: { span: number; value: string; label: string; tone?: "burn" | "held" }[];
}

export interface SupplyExample {
  steps: SupplyStep[];
  squares: number;
  bought: number;
  burned: number;
  locked: number;
  perSquare: string;
}

const SQUARES = 1000;
const ZERO = BigInt(0);

const n = (v: bigint) => formatUnits(v, 0);
const pct = (v: string | null) => (v === null ? "" : `${v.replace(/\.?0+$/, "")}%`);

export function supplyExample(example: SupplyState = EXAMPLE_SUPPLY): SupplyExample {
  const per = example.created / BigInt(SQUARES);
  const whole = (v: bigint) => {
    if (per === ZERO || v % per !== ZERO) throw new RangeError("The supply example has to divide into whole squares.");
    return Number(v / per);
  };
  const bought = whole(example.boughtBack);
  const burned = whole(example.burned);
  const locked = whole(example.locked);

  const [s0, s1, s2, s3] = exampleSteps(example).map((s) => readSupply(s));
  const ledger = (r: typeof s0): SupplyStep["ledger"] => [
    { label: "Total supply", value: n(r.total), note: r.burned > ZERO ? "What was created, less the burn" : "What the mint reports" },
    { label: "Burned", value: n(r.burned), note: r.burned > ZERO ? `${pct(r.shares.burnedOfCreated)} of the created supply` : undefined, tone: r.burned > ZERO ? "burn" : undefined },
    { label: "Locked", value: n(r.locked), note: r.locked > ZERO ? `${pct(r.shares.lockedOfTotal)} of the total supply` : undefined, tone: r.locked > ZERO ? "held" : undefined },
    { label: "Held by the treasury", value: n(r.treasury), note: r.treasury > ZERO ? `${pct(r.shares.treasuryOfTotal)} of the total supply` : undefined },
    { label: "Held by everyone else", value: n(r.float), note: `${pct(r.shares.floatOfTotal)} of the total supply` },
  ];

  const steps: SupplyStep[] = [
    {
      key: "created",
      label: "Created",
      title: `${n(example.created)} tokens are created.`,
      text: "This is the total supply. All of it can be held and traded.",
      ledger: ledger(s0),
      groups: [],
    },
    {
      key: "bought",
      label: "Bought back",
      title: `The treasury buys back ${n(example.boughtBack)}.`,
      text: `That is ${pct(s3.shares.boughtBackOfCreated)} of the created supply. Nothing is destroyed: the tokens move from the market into the treasury's wallet, and the total supply stays the same.`,
      ledger: ledger(s1),
      groups: [{ span: bought, value: n(example.boughtBack), label: "bought back" }],
    },
    {
      key: "burned",
      label: "Burned",
      title: `It burns ${n(example.burned)} of them.`,
      text: `Burned tokens no longer exist, so the total supply falls to ${n(s2.total)}. Everyone else still holds ${n(s2.float)}, which is now a larger share of a smaller total.`,
      ledger: ledger(s2),
      groups: [
        { span: burned, value: n(s2.burned), label: "burned", tone: "burn" },
        { span: bought - burned, value: n(s2.treasury), label: "held by the treasury" },
      ],
    },
    {
      key: "locked",
      label: "Locked",
      title: `It locks ${n(example.locked)} and keeps ${n(s3.treasury)}.`,
      text: "Locked tokens still exist and still count toward the total supply. They cannot move until the lock ends. What the treasury keeps can move at any time.",
      ledger: ledger(s3),
      groups: [
        { span: burned, value: n(s3.burned), label: "burned", tone: "burn" },
        { span: locked, value: n(s3.locked), label: "locked", tone: "held" },
        { span: bought - burned - locked, value: n(s3.treasury), label: "held" },
      ],
    },
  ];

  return { steps, squares: SQUARES, bought, burned, locked, perSquare: n(per) };
}
