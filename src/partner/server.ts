import { createServer } from "node:http";
import { Readable } from "node:stream";
import { fingerprint } from "@/lib/private/suite";
import { MAX_QUESTION, openPartner } from "./handle";

/** The partner as a small server of its own, for any host that runs Node. Built by `npm run partner:build`. */
const port = Number(process.env.PORT || 8787);
const partner = await openPartner({
  seed: process.env.PARTNER_SEED ?? "",
  keyId: Number(process.env.PARTNER_KEY_ID || 1),
  token: process.env.PARTNER_TOKEN?.trim() || undefined,
});

createServer(async (req, res) => {
  // Says that the partner is up and which key it holds, so anyone can compare it with the one Agate uses.
  if (req.method === "GET" && req.url === "/") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ publicKey: partner.publicKey, fingerprint: await fingerprint(partner.publicKey) }));
    return;
  }
  // Agate always says how long a question is. Nothing longer than one is taken in.
  if (req.method === "POST" && !(Number(req.headers["content-length"]) <= MAX_QUESTION)) {
    res.writeHead(413, { connection: "close" });
    res.end();
    return;
  }
  const gone = new AbortController();
  res.on("close", () => gone.abort());
  try {
    const headers = new Headers();
    for (const name of ["content-type", "authorization"]) {
      const value = req.headers[name];
      if (typeof value === "string") headers.set(name, value);
    }
    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const answer = await partner.handle(
      new Request("http://partner.invalid/", { method: req.method, headers, signal: gone.signal, ...(hasBody ? { body: Readable.toWeb(req) as ReadableStream, duplex: "half" } : {}) } as RequestInit),
    );
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    res.end(Buffer.from(await answer.arrayBuffer()));
  } catch {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  }
}).listen(port, async () => {
  console.log(`Partner on port ${port}, key ${await fingerprint(partner.publicKey)}`);
});
