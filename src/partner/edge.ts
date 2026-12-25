import { scanLimit } from "@/lib/solana/rpc";
import { MAX_QUESTION, partnerFromEnv } from "./handle";
import { partnerFromVault } from "./vault";

/**
 * The partner for hosts that start a function for a web request instead of keeping a server running, such as
 * Supabase Edge Functions. Built by `npm run partner:edge`.
 *
 * Such a host stops the function when it is idle and starts it again for the next question. The key pair is
 * opened once per start, and every question of the same start shares it. When that fails, the next question tries again.
 */
declare const Deno: { serve(handler: (request: Request) => Promise<Response>): unknown };

// Supabase has no shared memory and gives that name to ordinary memory. The library for the envelope refuses
// shared memory for a key and would then refuse every key.
if (typeof SharedArrayBuffer !== "undefined" && new ArrayBuffer(0) instanceof SharedArrayBuffer) Object.assign(globalThis, { SharedArrayBuffer: undefined });

// Supabase stops a function after two seconds of computing, together with every question it is answering at the
// time. A list of two million accounts comes close to that, so the partner stops reading well before.
scanLimit.accounts = 1_000_000;

let opening: ReturnType<typeof partnerFromEnv> | undefined;
const partner = () =>
  (opening ??= (process.env.PARTNER_SEED ? partnerFromEnv() : partnerFromVault()).catch((err) => {
    opening = undefined;
    throw err;
  }));

Deno.serve(async (request) => {
  const { hello, handle } = await partner();
  if (request.method === "GET") return hello();
  // The gate of such a host may leave the length out. The partner then counts what arrives, after it has checked the caller.
  if (Number(request.headers.get("content-length")) > MAX_QUESTION) return new Response(null, { status: 413 });
  return handle(request);
});
