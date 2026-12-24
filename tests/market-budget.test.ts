import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createCallBudget, MARKET_CALLS_PER_MINUTE } from "@/lib/market/budget";

const MIN = 60_000;

function setup(perMinute: number) {
  const state = { t: 1_000_000 };
  const budget = createCallBudget(perMinute, () => state.t);
  /** Sends a call if one may go out. True when it went. */
  const send = () => {
    if (budget.wait() > 0) return false;
    budget.count();
    return true;
  };
  return { state, budget, send };
}

describe("the count of calls to the market source", () => {
  it("is five a minute unless told otherwise, the number the source allows without a key", () => {
    expect(MARKET_CALLS_PER_MINUTE).toBe(5);
    const state = { t: 0 };
    const budget = createCallBudget(undefined, () => state.t);
    for (let i = 0; i < 5; i += 1) {
      expect(budget.wait()).toBe(0);
      budget.count();
    }
    expect(budget.wait()).toBeGreaterThan(0);
  });

  it("lets as many calls out in a minute as it was given, then says how many seconds are left of that minute", () => {
    const { state, budget, send } = setup(3);
    expect(send()).toBe(true);
    state.t += 20_000;
    expect(send()).toBe(true);
    state.t += 20_000;
    expect(send()).toBe(true);
    state.t += 5_000;
    // The first call went out 45 seconds ago.
    expect(budget.wait()).toBe(15);
    expect(send()).toBe(false);
  });

  it("rounds the wait up to whole seconds, so it never says zero while the minute is full", () => {
    const { state, budget, send } = setup(1);
    send();
    state.t += 45_500;
    // 14.5 seconds are left.
    expect(budget.wait()).toBe(15);
    state.t += 13_501;
    expect(budget.wait()).toBe(1);
    // One millisecond is left.
    state.t += 998;
    expect(budget.wait()).toBe(1);
    state.t += 1;
    expect(budget.wait()).toBe(0);
  });

  it("forgets a call once it is a minute old", () => {
    const { state, budget, send } = setup(2);
    send();
    state.t += 30_000;
    send();
    state.t += 29_999;
    expect(send()).toBe(false);
    state.t += 1;
    // The first call is now exactly a minute old, the second still counts.
    expect(send()).toBe(true);
    expect(budget.wait()).toBe(30);
  });

  it("counts nothing when it is only asked how long to wait", () => {
    const { budget, send } = setup(2);
    for (let i = 0; i < 10; i += 1) expect(budget.wait()).toBe(0);
    expect(send()).toBe(true);
    expect(send()).toBe(true);
    expect(send()).toBe(false);
  });

  it("lets nothing out while it is paused, and says how long the pause still lasts", () => {
    const { state, budget, send } = setup(5);
    budget.pause(60_000);
    expect(budget.wait()).toBe(60);
    expect(send()).toBe(false);
    state.t += 45_500;
    expect(budget.wait()).toBe(15);
    state.t += 14_500;
    expect(budget.wait()).toBe(0);
    expect(send()).toBe(true);
  });

  it("says the longer wait when it is paused and its minute is full as well", () => {
    const { state, budget, send } = setup(1);
    send();
    state.t += 50_000;
    // The pause ends five seconds from now, the minute of the call ten seconds from now.
    budget.pause(5_000);
    expect(budget.wait()).toBe(10);
    budget.pause(30_000);
    expect(budget.wait()).toBe(30);
  });

  it("keeps the longer pause when it is paused a second time", () => {
    const { state, budget } = setup(5);
    budget.pause(60_000);
    state.t += 10_000;
    budget.pause(5_000);
    expect(budget.wait()).toBe(50);
  });

  it("never lets more calls out in any minute than it was given, and holds none back without need", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 6 }), fc.array(fc.integer({ min: 0, max: 25_000 }), { minLength: 1, maxLength: 80 }), (perMinute, gaps) => {
        const { state, send } = setup(perMinute);
        const sent: number[] = [];
        for (const gap of gaps) {
          state.t += gap;
          const within = sent.filter((t) => state.t - t < MIN).length;
          const went = send();
          // A call goes out exactly when fewer than the allowed number went out in the minute before it.
          expect(went).toBe(within < perMinute);
          if (went) sent.push(state.t);
        }
        for (let i = 0; i < sent.length; i += 1) {
          expect(sent.filter((t) => t >= sent[i] && t - sent[i] < MIN).length).toBeLessThanOrEqual(perMinute);
        }
      }),
      { numRuns: 300 },
    );
  });
});
