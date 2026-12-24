import { vi } from "vitest";

/**
 * The registry with Agate's token launched, for a test that starts with
 * `vi.mock("@/lib/registry/agate", async () => (await import("./support/launched")).launchedRegistry())`.
 * Everything else in it stays the real thing, so the tests run what the site will run on that day.
 */
export async function launchedRegistry() {
  const real = await vi.importActual<typeof import("@/lib/registry/agate")>("@/lib/registry/agate");
  const { LAUNCHED } = await import("../fixtures/launched");
  real.AGATE_TOKEN.launch = LAUNCHED;
  return real;
}
