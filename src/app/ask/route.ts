import { OVERHEAD, QUESTION_SIZES } from "@/lib/private/frame";
import { ANSWER_TYPE, QUESTION_TYPE } from "@/lib/private/suite";
import { note } from "@/lib/server/log";
import { fail, guard } from "@/lib/server/respond";

/**
 * Agate's half of a private lookup.
 *
 * A sealed question comes in, goes to the partner and comes back as a sealed answer. This route sees who
 * is asking and never what is asked: it has no key. The partner gets the bytes and nothing else, so no
 * address, no browser and no cookie of the visitor reaches it.
 */
export const maxDuration = 90;

const MAX_QUESTION = QUESTION_SIZES[QUESTION_SIZES.length - 1] + OVERHEAD;

export async function POST(request: Request): Promise<Response> {
  const limited = guard(request, "ask");
  if (limited) return limited;
  if (request.headers.get("content-type") !== QUESTION_TYPE) return fail("INVALID_INPUT", "This is not a sealed question.");
  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_QUESTION) return fail("INVALID_INPUT", "This is not a sealed question.");

  const partner = process.env.PARTNER_URL?.trim();
  if (!partner) return fail("PROVIDER_ERROR", "This copy of Agate has no partner to answer private lookups.");
  const token = process.env.PARTNER_TOKEN?.trim();

  try {
    const res = await fetch(partner, {
      method: "POST",
      headers: { "content-type": QUESTION_TYPE, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body,
      signal: request.signal,
      redirect: "error",
      cache: "no-store",
    });
    if (res.headers.get("content-type") === ANSWER_TYPE && res.ok) {
      return new Response(res.body, { headers: { "content-type": ANSWER_TYPE, "cache-control": "no-store" } });
    }
    await res.body?.cancel();
    if (res.status === 422) return fail("INVALID_INPUT", "This page is older than the partner's key. Reload it and try again.");
    note("error", "[ask] the partner answered with status", res.status);
  } catch (err) {
    if (request.signal.aborted) return fail("TIMEOUT", "The request was cancelled.");
    note("error", "[ask] the partner could not be reached:", err instanceof Error ? err.name : "");
  }
  return fail("PROVIDER_ERROR", "The partner that answers private lookups cannot be reached right now.");
}
