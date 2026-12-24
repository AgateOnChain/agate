import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LINE_DESCRIPTOR, LINE_FLOWS, LINE_ROOTS, WORDMARK_CAPS } from "@/lib/agate/lettering";
import { BRAND_COLOURS, GROUND, STONE, STONE_COLOURS } from "@/lib/agate/palette";
import { emblemPaths } from "@/lib/agate/shape";
import { WORDMARK } from "@/lib/agate/wordmark";

const read = (path: string) => readFileSync(path, "utf8");

/** The custom properties of one rule in globals.css, by name. */
function tokens(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`No rule for ${selector} in globals.css`);
  const body = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

const css = read("src/app/globals.css");
const night = tokens(css, ":root,\n.night {");
const paper = tokens(css, "\n.paper {");
const ground = tokens(css, ".ground {");

describe("colours", () => {
  it("prints on the brand page what the stylesheet uses", () => {
    for (const c of BRAND_COLOURS) {
      expect(paper[c.token], `${c.name} on a light tile`).toBe(c.paper);
      expect(night[c.token], `${c.name} on the dark pages`).toBe(c.night);
    }
  });

  it("draws on a canvas with the colours of the stylesheet", () => {
    expect(GROUND).toMatchObject({ plate: ground["--bg"], ink: ground["--fg"], soft: ground["--fg-3"], faint: ground["--hair-strong"], buy: ground["--in"], sell: ground["--burn"] });
    // Trades have the same green and red on the stone as on the dark pages.
    expect(STONE).toMatchObject({ plate: STONE_COLOURS.dark[0], label: STONE_COLOURS.pale[0], buy: night["--in"], sell: night["--burn"] });
    expect(STONE_COLOURS.glow).toContain(paper["--fire"]);
    expect(STONE_COLOURS.glow).toContain(paper["--amber"]);
  });
});

describe("lettering", () => {
  const lines = { WORDMARK, WORDMARK_CAPS, LINE_ROOTS, LINE_FLOWS, LINE_DESCRIPTOR };

  it("holds the lines the brand files show", () => {
    expect(WORDMARK.text).toBe("Agate");
    expect(WORDMARK_CAPS.text).toBe("AGATE");
    expect(`${LINE_ROOTS.text} ${LINE_FLOWS.text}`).toBe("Follow the roots. See where value flows.");
  });

  it("is made of plain closed outlines inside its stated box", () => {
    for (const [name, l] of Object.entries(lines)) {
      expect(l.d, name).toMatch(/^[MLQCZ\d\s.-]+$/);
      expect(l.d.match(/M/g)?.length, name).toBe(l.d.match(/Z/g)?.length);
      const numbers = l.d.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
      const xs = numbers.filter((_, i) => i % 2 === 0);
      const ys = numbers.filter((_, i) => i % 2 === 1);
      // Curve control points lie inside a glyph's box as well, so every number must.
      expect(Math.min(...xs), name).toBeGreaterThanOrEqual(-1);
      expect(Math.max(...xs), name).toBeLessThanOrEqual(l.width + 1);
      expect(Math.min(...ys), name).toBeGreaterThanOrEqual(-l.ascent);
      expect(Math.max(...ys), name).toBeLessThanOrEqual(l.descent);
    }
  });

  it("keeps the capitals of the name centred in its box, which the logo relies on", () => {
    const middleOfBox = (WORDMARK.descent - WORDMARK.ascent) / 2;
    const middleOfCapitals = -WORDMARK.capHeight / 2;
    expect(Math.abs(middleOfBox - middleOfCapitals)).toBeLessThanOrEqual(1);
  });
});

describe("brand files", () => {
  const emblem = emblemPaths(100);
  const svgs = ["public/brand/agate-emblem-dark.svg", "public/brand/agate-emblem-light.svg", "public/brand/agate-logo-dark.svg", "public/brand/agate-logo-light.svg", "src/app/icon.svg"];

  it("are built from the emblem the site draws. If this fails, run `npm run brand`", () => {
    for (const file of svgs) {
      const text = read(file);
      for (const p of emblem) expect(text.includes(`d="${p.d}"`), `${file}: ${p.tone} band`).toBe(true);
    }
  });

  it("carry the name as the site draws it. If this fails, run `npm run brand`", () => {
    for (const file of ["public/brand/agate-logo-dark.svg", "public/brand/agate-logo-light.svg"]) expect(read(file).includes(`d="${WORDMARK.d}"`), file).toBe(true);
  });

  it("are plain drawings: no script, no link, nothing loaded from elsewhere, no path of a machine", () => {
    for (const file of svgs) {
      const text = read(file).replace('xmlns="http://www.w3.org/2000/svg"', "");
      expect(text, file).not.toMatch(/<script|<foreignObject|<image|<use|href=|url\(|https?:|\bon\w+=|\/Users\/|\/home\//i);
    }
  });

  it("have the sizes their names state", () => {
    const size = (file: string) => {
      const png = readFileSync(`public/brand/${file}`);
      return [png.readUInt32BE(16), png.readUInt32BE(20)];
    };
    expect(size("agate-banner-1500x500.png")).toEqual([1500, 500]);
    expect(size("agate-avatar-1024.png")).toEqual([1024, 1024]);
    expect(size("agate-social-preview-1200x630.png")).toEqual([1200, 630]);
  });

  it("include every file the brand page and the manifest link to", () => {
    const linked = [
      ...[...read("src/app/(app)/brand/page.tsx").matchAll(/"(\/brand\/[^"]+)"/g)].map((m) => m[1]),
      ...[...read("src/components/brand/EmblemPlates.tsx").matchAll(/"(\/brand\/[^"]+)"/g)].map((m) => m[1]),
      ...[...read("src/app/manifest.ts").matchAll(/"(\/icons\/[^"]+)"/g)].map((m) => m[1]),
    ];
    expect(linked.length).toBeGreaterThan(10);
    for (const href of linked) expect(existsSync(join("public", href)), href).toBe(true);
    // And nothing is left in the folder that no page offers.
    for (const name of readdirSync("public/brand")) expect(linked, name).toContain(`/brand/${name}`);
  });
});
