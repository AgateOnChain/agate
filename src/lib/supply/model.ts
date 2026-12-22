import { percentOf } from "@/lib/solana/format";

/**
 * Supply accounting, in whole base units and without floating point.
 *
 * A burn removes tokens from the total supply. A lock does not: locked tokens
 * still exist, they only cannot move. Tokens a treasury holds exist and can move.
 * Mixing these up is the usual way a supply figure goes wrong, so every share
 * below names what it is a share of.
 */

export interface SupplyState {
  /** Supply when the token was created. */
  created: bigint;
  /** What the treasury bought back from the market. */
  boughtBack: bigint;
  /** How much of that was burned. */
  burned: bigint;
  /** How much of that was locked. */
  locked: bigint;
}

export interface SupplyReading {
  /** Total supply now: created minus burned. This is what the mint reports. */
  total: bigint;
  burned: bigint;
  locked: bigint;
  /** Total supply without what is locked: every token that can change hands. */
  movable: bigint;
  /** Bought back, neither burned nor locked: the treasury holds it and can move it. */
  treasury: bigint;
  /** Total supply without locked and treasury tokens: what everyone else holds. */
  float: bigint;
  /** Percentages as text, each with its denominator in the name. Null when that denominator is zero. */
  shares: {
    boughtBackOfCreated: string | null;
    burnedOfCreated: string | null;
    burnedOfBoughtBack: string | null;
    lockedOfTotal: string | null;
    movableOfTotal: string | null;
    treasuryOfTotal: string | null;
    floatOfTotal: string | null;
  };
}

export type SupplyError = "negative" | "bought-back-exceeds-created" | "used-exceeds-bought-back";

const ZERO = BigInt(0);

export function checkSupply(s: SupplyState): SupplyError | null {
  if (s.created < ZERO || s.boughtBack < ZERO || s.burned < ZERO || s.locked < ZERO) return "negative";
  if (s.boughtBack > s.created) return "bought-back-exceeds-created";
  if (s.burned + s.locked > s.boughtBack) return "used-exceeds-bought-back";
  return null;
}

/** Reads a supply state. Throws on a state `checkSupply` rejects, so a caller cannot draw an impossible supply. */
export function readSupply(s: SupplyState, digits = 4): SupplyReading {
  const error = checkSupply(s);
  if (error) throw new RangeError(`Impossible supply: ${error}`);
  const total = s.created - s.burned;
  const treasury = s.boughtBack - s.burned - s.locked;
  const float = total - s.locked - treasury;
  return {
    total,
    burned: s.burned,
    locked: s.locked,
    movable: total - s.locked,
    treasury,
    float,
    shares: {
      boughtBackOfCreated: percentOf(s.boughtBack, s.created, digits),
      burnedOfCreated: percentOf(s.burned, s.created, digits),
      burnedOfBoughtBack: percentOf(s.burned, s.boughtBack, digits),
      lockedOfTotal: percentOf(s.locked, total, digits),
      movableOfTotal: percentOf(total - s.locked, total, digits),
      treasuryOfTotal: percentOf(treasury, total, digits),
      floatOfTotal: percentOf(float, total, digits),
    },
  };
}

/**
 * The example the site explains supply with. It is fictional and every page that
 * shows it says so: a supply of 1,000,000,000, of which a treasury buys back
 * 10,000,000, burns 4,000,000, locks 3,000,000 and keeps 3,000,000.
 */
export const EXAMPLE_SUPPLY: SupplyState = {
  created: BigInt("1000000000"),
  boughtBack: BigInt("10000000"),
  burned: BigInt("4000000"),
  locked: BigInt("3000000"),
};

/** The example, one event at a time: created, bought back, burned, locked. */
export function exampleSteps(example: SupplyState = EXAMPLE_SUPPLY): SupplyState[] {
  return [
    { created: example.created, boughtBack: ZERO, burned: ZERO, locked: ZERO },
    { created: example.created, boughtBack: example.boughtBack, burned: ZERO, locked: ZERO },
    { created: example.created, boughtBack: example.boughtBack, burned: example.burned, locked: ZERO },
    { ...example },
  ];
}
