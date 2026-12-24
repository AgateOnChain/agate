import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The product pages show what was found. How it was read is explained in the docs, so words about
 * providers, endpoints and relayers have no place in the views a reader looks at.
 */
const VIEWS = ["src/components/token", "src/components/projects", "src/components/watch", "src/app/(app)/watchlist", "src/app/(app)/projects", "src/components/roots", "src/components/tx", "src/components/treasury", "src/components/home"];
const TECHNICAL = [/What was read/, /RPC (provider|endpoint)/i, /keyed (RPC )?provider/i, /rate limited/i, /relayer/i, /finalized transactions?/i, /failed transactions? (is|are) not counted/i, /Public Solana endpoints/i, /Another pool can trade/, /not a forecast/, /Worked out by Agate/, /which Agate joined/, /could not read\./, /Name source/, /local storage, under the key/, /up to commit/];

/** The code of a file without its comments, which may name anything. */
const spoken = (file: string) =>
  readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");

describe("the words on the product pages", () => {
  for (const dir of VIEWS) {
    for (const name of readdirSync(dir).filter((f) => /\.tsx?$/.test(f))) {
      it(`${dir}/${name} leaves the reading method to the docs`, () => {
        const text = spoken(join(dir, name));
        expect(TECHNICAL.filter((t) => t.test(text)).map(String)).toEqual([]);
      });
    }
  }
});
