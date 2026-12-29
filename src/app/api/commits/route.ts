import { getHistory } from "@/lib/build/github";
import { COMMITS_FRESH_MS } from "@/lib/build/live";
import { note } from "@/lib/server/log";
import { fail, guard, ok } from "@/lib/server/respond";

/** The project's own commits up to now, the same for every visitor. The home page shows its recorded numbers when this fails. */
export async function GET(request: Request) {
  const limited = guard(request, "commits");
  if (limited) return limited;

  try {
    return ok(await getHistory(), COMMITS_FRESH_MS / 1000);
  } catch (err) {
    note("warn", "[api] commits:", err instanceof Error ? err.message : "unknown error");
    return fail("PROVIDER_ERROR", "The newest commits could not be read from GitHub just now.", 60);
  }
}
