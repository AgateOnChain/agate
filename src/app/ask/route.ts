import { OVERHEAD, QUESTION_SIZES } from "@/lib/private/frame";
import { OPEN_LOOKUPS, OPEN_TYPE } from "@/lib/private/mode";
import { ANSWER_TYPE, QUESTION_TYPE } from "@/lib/private/suite";
import { note } from "@/lib/server/log";
import { fail, failFrom, guard } from "@/lib/server/respond";

/**
 * Agate's half of a private lookup.
 *
 * A sealed question comes in, goes to the partner and comes back as a sealed answer. This route sees who
 * is asking and never what is asked: it has no key. The partner gets the bytes and nothing else, so no
 * address, no browser and no cookie of the visitor reaches it.
 *
 * A copy that was built to answer itself takes an open question instead. It sees both, and its pages say so.
 */
export const maxDuration = 90;

const MAX_QUESTION = QUESTION_SIZES[QUESTION_SIZES.length - 1] + OVERHEAD;

export async function POST(request: Request): Promise<Response> {
  const limited = guard(request, "ask");
  if (limited) return limited;
  if (OPEN_LOOKUPS) return answerHere(request);
  if (request.headers.get("content-type") !== QUESTION_TYPE) return fail("INVALID_INPUT", "This is not a sealed question.");
  const body = await request.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_QUESTION) return fail("INVALID_INPUT", "This is not a sealed question.");

  const partner = process.env.PARTNER_URL?.trim();
  if (!partner) return fail("PROVIDER_ERROR", "This copy of Agate has no partner to answer private lookups.");
  const token = process.env.PARTNER_TOKEN?.trim();

  const pass = () =>
    fetch(partner, {
      method: "POST",
      headers: { "content-type": QUESTION_TYPE, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body,
      signal: request.signal,
      redirect: "error",
      cache: "no-store",
    });

  try {
    let res = await pass();
    // A host that runs the partner as a function may stop it in the middle of an answer. The next one starts fresh.
    if (res.status >= 500) {
      await res.body?.cancel();
      res = await pass();
    }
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

/** Reads the answer on this server. Like the partner, it writes no question into a log. */
async function answerHere(request: Request): Promise<Response> {
  const question = request.headers.get("content-type") === OPEN_TYPE ? await request.text() : "";
  if (!question || question.length > MAX_QUESTION) return fail("INVALID_INPUT", "This question cannot be read.");
  try {
    // Loaded here alone, so a copy with a partner carries no code that could read a question.
    const { answer } = await import("@/partner/routes");
    const { status, body } = await answer(question, request.signal);
    return Response.json(body, { status, headers: { "cache-control": "no-store" } });
  } catch (err) {
    return failFrom(err);
  }
}
