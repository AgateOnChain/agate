"use client";

import type { Answer } from "@/lib/private/frame";
import { OPEN_TYPE } from "@/lib/private/mode";

/** Asks Agate's own server. The question travels in the body, so it stands in no address and in no list of requests. */
export async function askOpenly(question: string, signal?: AbortSignal): Promise<Answer> {
  const res = await fetch("/ask", { method: "POST", headers: { "content-type": OPEN_TYPE }, body: question, signal, cache: "no-store" });
  return { status: res.status, body: await res.json().catch(() => null) };
}
