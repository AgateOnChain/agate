import { MAX_QUESTION, partnerFromEnv } from "./handle";

/**
 * The partner for hosts that start a function for a web request instead of keeping a server running, such as
 * Supabase Edge Functions. Built by `npm run partner:edge`.
 *
 * Such a host stops the function when it is idle and starts it again for the next question. Opening the key
 * pair is the only thing done at the start, and every question of the same start shares it.
 */
declare const Deno: { serve(handler: (request: Request) => Promise<Response>): unknown };

const partner = partnerFromEnv();

Deno.serve(async (request) => {
  const { hello, handle } = await partner;
  if (request.method === "GET") return hello();
  // The gate of such a host may leave the length out. The partner then counts what arrives, after it has checked the caller.
  if (Number(request.headers.get("content-length")) > MAX_QUESTION) return new Response(null, { status: 413 });
  return handle(request);
});
