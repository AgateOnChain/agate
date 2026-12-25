import { createHash, timingSafeEqual } from "node:crypto";
import { KeyConfig, OHTTPServer } from "ohttp-ts";
import { type Answer, ANSWER_SIZES, OVERHEAD, pack, QUESTION_SIZES, squeeze, unpack } from "@/lib/private/frame";
import { ANSWER_TYPE, fingerprint, fromBase64, QUESTION_TYPE, suite, toBase64 } from "@/lib/private/suite";
import { note } from "@/lib/server/log";
import { answer as answerQuestion } from "./routes";

/**
 * The partner's half of a private lookup.
 *
 * It opens a sealed question, reads the answer from Solana and seals it again. It learns what is asked and
 * not by whom: the request comes from Agate's server and carries nothing of the visitor. It writes no
 * question into a log.
 */

export interface PartnerOptions {
  /** 32 random bytes in base64. The key pair is worked out from them, so this is the one secret. */
  seed: string;
  /** 0 to 255. Raise it with every new seed, so an old page is told to reload. */
  keyId?: number;
  /** When set, only a caller that sends it is answered. */
  token?: string;
  /** The SHA-256 of that token in hex, for a partner that is not to know the token itself. */
  tokenHash?: string;
  /** Replaced in tests. */
  answer?: (question: string, signal?: AbortSignal) => Promise<Answer>;
}

export const MAX_QUESTION = QUESTION_SIZES[QUESTION_SIZES.length - 1] + OVERHEAD;
const refuse = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

function allowed(request: Request, tokenHash: string): boolean {
  const given = Buffer.from(sha256(/^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? ""));
  const wanted = Buffer.from(tokenHash);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/** The partner as its host has set it up. */
export const partnerFromEnv = () =>
  openPartner({
    seed: process.env.PARTNER_SEED ?? "",
    keyId: Number(process.env.PARTNER_KEY_ID || 1),
    token: process.env.PARTNER_TOKEN?.trim() || undefined,
  });

export async function openPartner({ seed, keyId = 1, token, tokenHash = token && sha256(token), answer = answerQuestion }: PartnerOptions) {
  const bytes = fromBase64(seed);
  if (bytes.length !== 32) throw new Error("PARTNER_SEED has to be 32 bytes in base64. `npm run partner:key` makes one.");
  const config = await KeyConfig.derive(suite(), bytes, keyId);
  const server = new OHTTPServer([config]);
  /** What Agate is built with as NEXT_PUBLIC_PARTNER_KEY. Public: it only locks, it cannot open. */
  const publicKey = toBase64(KeyConfig.serialize(config));

  return {
    publicKey,

    /** Says that the partner is up and which key it holds, so anyone can compare it with the one Agate uses. */
    async hello(): Promise<Response> {
      return Response.json({ publicKey, fingerprint: await fingerprint(publicKey) }, { headers: { "cache-control": "no-store" } });
    },

    async handle(request: Request): Promise<Response> {
      if (request.method !== "POST") return refuse(405);
      if (tokenHash && !allowed(request, tokenHash)) return refuse(401);
      if (request.headers.get("content-type") !== QUESTION_TYPE) return refuse(415);
      const body = await request.arrayBuffer();
      if (body.byteLength > MAX_QUESTION) return refuse(413);

      let opened;
      let question: string;
      try {
        opened = await server.decapsulateRequest(new Request(request.url, { method: "POST", headers: { "content-type": QUESTION_TYPE }, body }));
        question = new TextDecoder("utf-8", { fatal: true }).decode(unpack(new Uint8Array(await opened.request.arrayBuffer())));
      } catch {
        // Sealed for another key, or not sealed at all.
        return refuse(422);
      }

      let result: Answer;
      try {
        result = await answer(question, request.signal);
      } catch (err) {
        note("error", "[partner] unexpected error", err);
        result = { status: 502, body: { error: { code: "PROVIDER_ERROR", message: "Something went wrong while reading from Solana." } } };
      }
      const text = new TextEncoder().encode(JSON.stringify(result));
      const sealed = await opened.context.encapsulateResponse(new Response(pack(await squeeze(text), ANSWER_SIZES)));
      return new Response(sealed.body, { headers: { "content-type": ANSWER_TYPE, "cache-control": "no-store" } });
    },
  };
}
