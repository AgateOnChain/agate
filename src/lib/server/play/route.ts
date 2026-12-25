import "server-only";
import { note } from "../log";
import { fail, guard, ok } from "../respond";
import { PlayError } from "./ranking";
import { store, StoreError, type Store } from "./store";

/** The longest song has some 150 hits of up to nine characters each. */
const BODY_MAX = 8000;

export const closed = () => fail("NOT_FOUND", "This copy of Agate keeps no ranking.");

/** One request that changes the ranking: counted, read, answered and never cached. */
export async function play(request: Request, work: (store: Store, input: Record<string, unknown>) => Promise<unknown>): Promise<Response> {
  const limited = guard(request, "play");
  if (limited) return limited;
  // Another site's form cannot send this type without asking first, and it is never allowed to.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("INVALID_INPUT", "Send JSON.");
  const db = store();
  if (!db) return closed();
  try {
    const text = await request.text();
    if (text.length > BODY_MAX) return fail("INVALID_INPUT", "This is more than a run can hold.");
    const input: unknown = JSON.parse(text);
    if (!input || typeof input !== "object") return fail("INVALID_INPUT", "Send an object.");
    return ok(await work(db, input as Record<string, unknown>), 0);
  } catch (err) {
    return refuse(err);
  }
}

export function refuse(err: unknown): Response {
  if (err instanceof PlayError) return fail(err.code, err.message);
  if (err instanceof SyntaxError) return fail("INVALID_INPUT", "Send JSON.");
  note("error", "[play]", err instanceof StoreError ? `the ranking cannot be reached: ${err.message}` : err);
  return fail("PROVIDER_ERROR", "The ranking cannot be reached right now. Try again in a moment.", 10);
}
