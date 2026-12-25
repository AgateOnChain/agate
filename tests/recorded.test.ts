import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readingFrom, type Recording } from "@/lib/home/recorded";
import { OWN_RECORDING } from "@/content/recorded";
import { projectBySlug } from "@/lib/registry/projects";
import { formatUnits } from "@/lib/solana/format";

vi.mock("@/lib/registry/agate", async () => (await import("./support/launched")).launchedRegistry());

/**
 * The home page draws Agate's own treasury from a recording once its token exists.
 * Until then the same code is kept honest with one recorded reading of another project.
 */
const recorded = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/recorded/snowball-treasury.json", import.meta.url)), "utf8")) as Recording;
// The recorded wallets stand in for Agate's own, as they do in `fixtures/launched.ts`.
const recording: Recording = { ...recorded, project: "agate" };
const reading = readingFrom(recording);
const big = (text: string) => BigInt(text);
const sum = (values: bigint[]) => values.reduce((a, b) => a + b, BigInt(0));

describe("the recorded treasury reading", () => {
  it("is not shown for Agate before its token exists", () => {
    expect(OWN_RECORDING).toBeNull();
  });

  it("accounts for every lamport claimed: sent on, sent elsewhere and stayed add up to it", () => {
    const { claimed, sent, sentElsewhere, stayed } = recording.claims;
    expect(sum([...Object.values(sent).map(big), big(sentElsewhere), big(stayed)])).toBe(big(claimed));
  });

  it("names the token from the registry and counts what was read", () => {
    const project = projectBySlug(recording.project)!;
    expect(reading.project).toEqual({ slug: project.slug, name: project.name, symbol: project.symbol, site: project.site });
    expect(reading.walletsRead).toBe(Object.keys(recording.wallets).length);
    expect(reading.transactions).toBe(Object.values(recording.wallets).reduce((n, w) => n + w.counted, 0));
    expect(reading.claims.count).toBe(recording.claims.count);
    expect(reading.claims.claimed).toBe(`${formatUnits(big(recording.claims.claimed), 9, { maxFraction: 9 })} SOL`);
  });

  it("hands out exactly the lines of the figure, and no part that received something is drawn as nothing", () => {
    const { flow } = reading;
    expect(flow.parts.length).toBeGreaterThan(1);
    expect(flow.parts.reduce((n, p) => n + p.lines, 0)).toBe(flow.lines);
    const amounts: Record<string, bigint> = { ...Object.fromEntries(Object.entries(recording.claims.sent).map(([k, v]) => [k, big(v)])), elsewhere: big(recording.claims.sentElsewhere), stayed: big(recording.claims.stayed) };
    for (const part of flow.parts) {
      const amount = amounts[part.key] ?? BigInt(0);
      if (amount > BigInt(0)) expect(part.lines, part.label).toBeGreaterThan(0);
      else expect(part.lines, part.label).toBe(0);
    }
    if (flow.burn) expect(flow.burn.lines).toBeLessThanOrEqual(flow.parts[0].lines);
  });

  it("links the wallets of the figure to their explorer pages and nothing else", () => {
    const project = projectBySlug(recording.project)!;
    expect(reading.flow.hub.href).toBe(`/roots/open#${project.treasury!.income}`);
    for (const part of reading.flow.parts) {
      if (part.key === "elsewhere" || part.key === "stayed") expect(part.href).toBeUndefined();
      else expect(part.href).toBe(`/roots/open#${part.key}`);
    }
  });

  it("sets what the project states next to what was observed, in percent with two decimals", () => {
    expect(reading.comparison.length).toBeGreaterThan(0);
    for (const row of reading.comparison) {
      expect(row.observed, row.label).toMatch(/^\d+\.\d{2}$/);
      expect(row.stated, row.label).not.toBeNull();
      expect(row.of.length).toBeGreaterThan(0);
    }
    // Observed shares of the claimed SOL never add up to more than all of it.
    const ofClaimed = reading.comparison.filter((r) => r.of === "of the SOL claimed").reduce((n, r) => n + Number(r.observed), 0);
    expect(ofClaimed).toBeLessThanOrEqual(100);
  });

  it("draws the root figure from recorded addresses only, each root between two nodes of the figure", () => {
    const { roots } = reading;
    const ids = new Set(roots.nodes.map((n) => n.id));
    expect(ids.size).toBe(roots.nodes.length);
    expect(roots.nodes.filter((n) => n.level === 0)).toHaveLength(1);
    expect(roots.edges.length).toBeGreaterThan(0);
    for (const edge of roots.edges) {
      expect(ids.has(edge.from), edge.id).toBe(true);
      expect(ids.has(edge.to), edge.id).toBe(true);
      expect(edge.transfers).toBeGreaterThan(0);
    }
    for (const node of roots.nodes) if (node.href) expect(node.href).toMatch(/^\/roots\/open#[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  });

  it("says when the reading was made and which period it covers", () => {
    expect(reading.recorded).toMatch(/UTC$/);
    expect(reading.period.until).toMatch(/UTC$/);
    expect(reading.period.wholeHistory).toBe(recording.period.wholeHistory);
  });
});
