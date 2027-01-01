import { RateLimiter, TtlCache } from "@/lib/cache";
import type { Answer } from "@/lib/private/frame";
import { fail } from "@/lib/server/respond";
import * as account from "./account";
import * as activity from "./activity";
import * as balances from "./balances";
import * as funding from "./funding";
import * as holders from "./holders";
import * as launch from "./launch";
import * as origins from "./origins";
import * as pool from "./pool";
import * as price from "./price";
import * as token from "./token";
import * as tx from "./tx";

/**
 * Requests per minute for everybody together, by kind. The partner cannot tell visitors apart, so it only
 * protects the providers behind it. How much one visitor may ask is counted by Agate, which cannot read what.
 */
export const CEILINGS = { account: 900, activity: 900, token: 900, holders: 90, tx: 900, launch: 60, origins: 240, pool: 240, price: 60 } as const;
type Kind = keyof typeof CEILINGS;

/** `id` is what the route calls the part of the path between the slashes, if there is one. */
type Handler = (request: Request, params: never) => Promise<Response>;
const ROUTES: { path: RegExp; id?: string; kind: Kind; GET: Handler }[] = [
  { path: /^\/api\/account\/([^/]+)$/, id: "address", kind: "account", GET: account.GET as Handler },
  { path: /^\/api\/account\/([^/]+)\/activity$/, id: "address", kind: "activity", GET: activity.GET as Handler },
  { path: /^\/api\/account\/([^/]+)\/funding$/, id: "address", kind: "activity", GET: funding.GET as Handler },
  { path: /^\/api\/origins$/, kind: "origins", GET: origins.GET as Handler },
  { path: /^\/api\/token\/([^/]+)$/, id: "mint", kind: "token", GET: token.GET as Handler },
  { path: /^\/api\/token\/([^/]+)\/balances$/, id: "mint", kind: "token", GET: balances.GET as Handler },
  { path: /^\/api\/token\/([^/]+)\/holders$/, id: "mint", kind: "holders", GET: holders.GET as Handler },
  { path: /^\/api\/token\/([^/]+)\/launch$/, id: "mint", kind: "launch", GET: launch.GET as Handler },
  { path: /^\/api\/token\/([^/]+)\/pool$/, id: "mint", kind: "pool", GET: pool.GET as Handler },
  { path: /^\/api\/token\/([^/]+)\/price$/, id: "mint", kind: "price", GET: price.GET as Handler },
  { path: /^\/api\/tx\/([^/]+)$/, id: "sig", kind: "tx", GET: tx.GET as Handler },
];

const ceilings = Object.fromEntries(Object.entries(CEILINGS).map(([kind, limit]) => [kind, new RateLimiter(limit, 60_000)])) as Record<Kind, RateLimiter>;

/** Answers are the same for everyone, so one that is still fresh is handed out again. Keyed by the question alone. */
const answers = new TtlCache<Answer>(400);

const toAnswer = async (res: Response): Promise<Answer> => ({ status: res.status, body: await res.json() });

/** Answers one question. `question` is a path of the data API with its query, such as `/api/account/…`. */
export async function answer(question: string, signal?: AbortSignal): Promise<Answer> {
  let url: URL;
  try {
    url = new URL(question, "https://partner.invalid");
  } catch {
    return toAnswer(fail("INVALID_INPUT", "This question cannot be read."));
  }
  const route = question.startsWith("/api/") ? ROUTES.find((r) => r.path.test(url.pathname)) : undefined;
  if (!route) return toAnswer(fail("NOT_FOUND", "There is no such question."));

  const key = url.pathname + url.search;
  const kept = answers.get(key);
  if (kept) return kept.value;
  const wait = ceilings[route.kind].check("everyone");
  if (wait > 0) return toAnswer(fail("PROVIDER_LIMIT", "Many people are looking something up right now. Agate will try again in a moment.", wait));

  const params = route.id ? { [route.id]: route.path.exec(url.pathname)![1] } : {};
  const res = await route.GET(new Request(url, { signal }), params as never);
  const result = await toAnswer(res);
  const fresh = /s-maxage=(\d+)/.exec(res.headers.get("cache-control") ?? "");
  if (res.ok && fresh) answers.set(key, result, Number(fresh[1]) * 1000);
  return result;
}
