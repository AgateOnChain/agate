"use client";

import { KeyConfig, OHTTPClient } from "ohttp-ts";
import type { ApiError } from "@/lib/solana/types";
import { type Answer, pack, QUESTION_SIZES, unpack, unsqueeze } from "@/lib/private/frame";
import { ANSWER_TYPE, fromBase64, INSIDE, QUESTION_TYPE, suite } from "@/lib/private/suite";
import { noteSent } from "./sent";

/**
 * Asks for data without telling Agate what is asked.
 *
 * The question is encrypted here, for the partner's key. Agate passes it on and can read neither the
 * question nor the answer. The partner can read both, and is not told who asked. `docs/private-lookups.md`
 * describes the whole way, and what it does not hide.
 */

const failure = (code: ApiError["error"]["code"], message: string, status = 502): Answer => ({ status, body: { error: { code, message } } satisfies ApiError });

let opened: { key: string; client: OHTTPClient } | null = null;
function clientFor(key: string): OHTTPClient {
  if (opened?.key !== key) opened = { key, client: new OHTTPClient(suite(), KeyConfig.parse(fromBase64(key))) };
  return opened.client;
}

const PARTNER_KEY = process.env.NEXT_PUBLIC_PARTNER_KEY;

/** Encrypts a question for the partner. What comes out has the same length for every address and never looks the same twice. */
export async function seal(question: string, key: string) {
  const { init, context } = await clientFor(key).encapsulateRequest(new Request(INSIDE, { method: "POST", body: pack(new TextEncoder().encode(question), QUESTION_SIZES) }));
  return { bytes: new Uint8Array(await new Response(init.body).arrayBuffer()), context };
}

/** A question sealed only to be looked at. It is sent to no one. Null where this browser or this copy of Agate cannot seal. */
export async function sealToShow(question: string): Promise<Uint8Array | null> {
  if (!PARTNER_KEY || !globalThis.crypto?.subtle) return null;
  return (await seal(question, PARTNER_KEY)).bytes;
}

export async function askPrivately(question: string, signal?: AbortSignal, key = PARTNER_KEY): Promise<Answer> {
  if (!key) return failure("PROVIDER_ERROR", "This copy of Agate has no partner to answer private lookups.", 503);
  if (!globalThis.crypto?.subtle) return failure("PROVIDER_ERROR", "This page has to be opened over https, or your browser cannot encrypt your question.");

  const { bytes, context } = await seal(question, key);
  signal?.throwIfAborted();
  noteSent(bytes);

  const res = await fetch("/ask", { method: "POST", headers: { "content-type": QUESTION_TYPE }, body: bytes, signal, cache: "no-store" });
  if (!res.ok || res.headers.get("content-type") !== ANSWER_TYPE) {
    // Agate itself answered: too many questions, or the partner could not be reached.
    const body = (await res.json().catch(() => null)) as ApiError | null;
    return body?.error ? { status: res.status, body } : failure("PROVIDER_ERROR", `The request failed with status ${res.status}.`, res.status);
  }
  const inner = await context.decapsulateResponse(res);
  const text = new TextDecoder().decode(await unsqueeze(unpack(new Uint8Array(await inner.arrayBuffer()))));
  return JSON.parse(text) as Answer;
}
