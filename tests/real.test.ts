import { describe, expect, it } from "vitest";
import { isReal } from "@/lib/registry/real";
import { LAUNCHED } from "./fixtures/launched";

const MINT = LAUNCHED.mint;
const OTHER = "So11111111111111111111111111111111111111112";
const says = (raw: string, mint: string | null = MINT) => isReal(raw, mint)?.is ?? null;

describe("whether an address is the real $AGATE", () => {
  it("is a yes for the whole address and nothing less", () => {
    expect(says(MINT)).toBe("yes");
    expect(says(`  ${MINT}\n`)).toBe("yes");
    expect(says(OTHER)).toBe("no");
    expect(says(MINT.slice(0, -1))).not.toBe("yes");
    expect(says(`${MINT.slice(0, 6)}...${MINT.slice(-6)}`)).toBe("unclear");
    // The same letters in another case are another address.
    expect(says(MINT.toLowerCase())).not.toBe("yes");
  });

  it("is never a yes before the launch", () => {
    for (const raw of [MINT, OTHER, `https://solscan.io/token/${MINT}`]) {
      expect(says(raw, null)).toBe("no");
      expect(isReal(raw, null)?.title).toContain("has not launched");
    }
  });

  it("reads the address in a link, and does not speak for the site", () => {
    const answer = isReal(`https://pump.fun/coin/${MINT}`, MINT)!;
    expect(answer.is).toBe("yes");
    expect(answer.text).toContain("nothing about the site");
    expect(says(`dexscreener.com/solana/${OTHER}`)).toBe("no");
    expect(says("https://useagate.com/treasury")).toBe("unclear");
  });

  it("gives no yes to a link that names the real address beside another", () => {
    expect(says(`https://example.com/swap/${MINT}-${OTHER}`)).toBe("unclear");
    expect(says(`https://example.com/${OTHER}?ref=${MINT}`)).toBe("unclear");
  });

  it("asks for an address when it gets something else", () => {
    expect(says("")).toBeNull();
    expect(says("   ")).toBeNull();
    for (const raw of ["agate", "$AGATE", "0x52908400098527886E0F7030069857D2E4169EE7", "is this real?", "1".repeat(64)]) expect(says(raw), raw).toBe("unclear");
  });
});
