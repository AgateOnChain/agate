import { beforeEach, describe, expect, it, vi } from "vitest";
import { ok } from "@/lib/server/respond";

/** Which question reaches which reading, and how often a reading is made. The readings themselves are replaced. */
const read = vi.fn();
const reading = (name: string) => ({ GET: (request: Request, params: Record<string, string>) => read(name, params, new URL(request.url).search) });
for (const name of ["account", "activity", "balances", "funding", "holders", "launch", "origins", "pool", "price", "token", "tx"]) vi.doMock(`@/partner/routes/${name}`, () => reading(name));

const { answer, CEILINGS } = await import("@/partner/routes");

beforeEach(() => {
  read.mockReset();
  read.mockImplementation(async () => ok({ fine: true }, 0));
});

describe("the partner's questions", () => {
  it("reach the reading they are meant for, with the address and the rest of the question", async () => {
    const all: [string, string, Record<string, string>, string][] = [
      ["/api/account/A1", "account", { address: "A1" }, ""],
      ["/api/account/A1/activity?limit=5&before=S", "activity", { address: "A1" }, "?limit=5&before=S"],
      ["/api/account/A1/funding", "funding", { address: "A1" }, ""],
      ["/api/origins?of=a,b", "origins", {}, "?of=a,b"],
      ["/api/token/M1", "token", { mint: "M1" }, ""],
      ["/api/token/M1/balances?accounts=a,b", "balances", { mint: "M1" }, "?accounts=a,b"],
      ["/api/token/M1/holders", "holders", { mint: "M1" }, ""],
      ["/api/token/M1/launch", "launch", { mint: "M1" }, ""],
      ["/api/token/M1/pool", "pool", { mint: "M1" }, ""],
      ["/api/token/M1/price", "price", { mint: "M1" }, ""],
      ["/api/tx/S1", "tx", { sig: "S1" }, ""],
    ];
    for (const [question, name, params, query] of all) {
      expect(await answer(question), question).toEqual({ status: 200, body: { fine: true } });
      expect(read, question).toHaveBeenLastCalledWith(name, params, query);
    }
  });

  it("are refused when there is no such reading", async () => {
    for (const bad of ["", "/", "/api", "/api/account", "/api/account/", "/api/account/A/B/C", "https://example.com/api/tx/S", "//example.com/api/tx/S", "/api/trending"]) {
      expect((await answer(bad)).status, bad).toBe(404);
    }
    expect(read).not.toHaveBeenCalled();
  });

  it("are read once while an answer is fresh, and again when a route wants no keeping", async () => {
    read.mockImplementation(async () => ok({ kept: true }, 60));
    await answer("/api/tx/KEPT");
    expect(await answer("/api/tx/KEPT")).toEqual({ status: 200, body: { kept: true } });
    expect(read).toHaveBeenCalledTimes(1);
    read.mockImplementation(async () => ok({}, 0));
    await answer("/api/tx/LIVE");
    await answer("/api/tx/LIVE");
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("wait when everybody together asks more than the providers allow, for that kind only", async () => {
    let last = await answer("/api/token/M/launch?n=0");
    for (let i = 1; i <= CEILINGS.launch; i++) last = await answer(`/api/token/M/launch?n=${i}`);
    expect(last.status).toBe(503);
    expect((last.body as { error: { code: string; retryAfter: number } }).error).toMatchObject({ code: "PROVIDER_LIMIT", retryAfter: expect.any(Number) });
    expect((await answer("/api/account/STILL")).status).toBe(200);
  });
});
