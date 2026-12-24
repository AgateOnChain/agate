import { describe, expect, it } from "vitest";
import { DETAIL_SCALE, detailFrom, fitMap, MAX_FIT_SCALE, MIN_SCALE, reachOfMap } from "@/lib/token/camera";

describe("how far a token map reaches", () => {
  it("is the farthest address from the middle, with room for its mark", () => {
    const reach = reachOfMap([{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: -120, y: 50 }], 46);
    expect(reach).toBeCloseTo(130 + 14, 6);
  });

  it("is never less than the token's own stone", () => {
    expect(reachOfMap([{ x: 0, y: 0 }], 46)).toBeCloseTo(46 + 14, 6);
    expect(reachOfMap([], 30)).toBeCloseTo(30 + 14, 6);
  });
});

describe("fitting a token map into its frame", () => {
  it("has nothing to say about a frame with no size", () => {
    expect(fitMap({ w: 0, h: 580 }, 200, false)).toBeNull();
    expect(fitMap({ w: 900, h: 0 }, 200, false)).toBeNull();
  });

  it("keeps room for labels on both sides of a wide frame and scales to the tighter side", () => {
    // Width leaves (900 - 236) / 400 = 1.66, height leaves (580 - 122) / 400 = 1.145.
    expect(fitMap({ w: 900, h: 580 }, 200, false)!.z).toBeCloseTo(1.145, 3);
    // A narrower frame is limited by its width: (600 - 236) / 400 = 0.91.
    expect(fitMap({ w: 600, h: 580 }, 200, false)!.z).toBeCloseTo(0.91, 3);
  });

  it("keeps less room for labels in a frame as narrow as a phone", () => {
    // (400 - 116) / 400 = 0.71, where the wide margins would leave 0.41.
    expect(fitMap({ w: 400, h: 580 }, 200, false)!.z).toBeCloseTo(0.71, 3);
  });

  it("never enlarges a small map beyond a quarter over its size, nor shrinks one out of sight", () => {
    expect(fitMap({ w: 1600, h: 1200 }, 60, false)!.z).toBe(MAX_FIT_SCALE);
    expect(fitMap({ w: 300, h: 300 }, 5000, false)!.z).toBe(MIN_SCALE);
  });

  it("puts the middle of the map in the middle of the room left above the legend", () => {
    const fit = fitMap({ w: 900, h: 580 }, 200, false)!;
    expect(fit.x).toBe(450);
    expect(fit.y).toBe(40 + (580 - 40 - 82) / 2);
  });

  it("shows a token with no addresses around it at its own size", () => {
    expect(fitMap({ w: 320, h: 300 }, 400, true)!.z).toBe(1);
  });

  it("names the scale from which second lines are drawn", () => {
    expect(DETAIL_SCALE).toBe(0.8);
    // A map with a handful of addresses keeps its second lines a little longer.
    expect(detailFrom(60)).toBe(DETAIL_SCALE);
    expect(detailFrom(16)).toBeLessThan(DETAIL_SCALE);
  });
});
