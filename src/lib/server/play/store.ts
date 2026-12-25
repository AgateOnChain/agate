import "server-only";
import { createHash } from "node:crypto";

/*
 * Where the ranking is kept: a Redis database that is asked over HTTPS. The same few commands also run
 * on a small stand-in in memory, for development and for the tests.
 */

export type Command = [name: string, ...args: (string | number)[]];

export interface Store {
  /** Runs the commands in order and answers each one. */
  run(...commands: Command[]): Promise<unknown[]>;
  /** Signs what the server hands out and wants back unchanged. */
  secret: string;
}

export class StoreError extends Error {}

export function redisStore(url: string, token: string): Store {
  return {
    secret: createHash("sha256").update(`agate play ${token}`).digest("hex"),
    async run(...commands) {
      let answer: unknown;
      try {
        const res = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify(commands),
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new StoreError(`status ${res.status}`);
        answer = await res.json();
      } catch (err) {
        throw err instanceof StoreError ? err : new StoreError((err as Error).message);
      }
      if (!Array.isArray(answer) || answer.length !== commands.length) throw new StoreError("an answer of another shape");
      return answer.map((a: { result?: unknown; error?: string }, i) => {
        if (a?.error) throw new StoreError(`${commands[i][0]}: ${a.error}`);
        return a?.result ?? null;
      });
    },
  };
}

/** Knows exactly the commands the ranking uses, and answers them the way Redis does. */
export function memoryStore(now: () => number = Date.now): Store {
  const values = new Map<string, { value: string; until: number }>();
  const hashes = new Map<string, Map<string, string>>();
  const sets = new Map<string, Map<string, number>>();
  const of = <T>(m: Map<string, Map<string, T>>, key: string) => m.get(key) ?? m.set(key, new Map()).get(key)!;
  const best = (key: string) => [...(sets.get(key) ?? [])].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1));

  const one = ([name, k, ...rest]: Command): unknown => {
    const key = String(k);
    const args = rest.map(String);
    switch (name) {
      case "SET": {
        // SET key value [NX EX seconds]
        const held = values.get(key);
        if (args[1] === "NX" && held && held.until > now()) return null;
        values.set(key, { value: args[0], until: args[3] ? now() + Number(args[3]) * 1000 : Infinity });
        return "OK";
      }
      case "GET": {
        const held = values.get(key);
        return held && held.until > now() ? held.value : null;
      }
      case "EXPIRE":
        // Nothing here lives long enough for it to matter.
        return 1;
      case "HSET": {
        const h = of(hashes, key);
        let added = 0;
        for (let i = 0; i < args.length; i += 2) {
          if (!h.has(args[i])) added++;
          h.set(args[i], args[i + 1]);
        }
        return added;
      }
      case "HSETNX": {
        const h = of(hashes, key);
        if (h.has(args[0])) return 0;
        h.set(args[0], args[1]);
        return 1;
      }
      case "HGET":
        return hashes.get(key)?.get(args[0]) ?? null;
      case "HMGET":
        return args.map((f) => hashes.get(key)?.get(f) ?? null);
      case "HDEL":
        return args.filter((f) => hashes.get(key)?.delete(f)).length;
      case "ZADD": {
        // ZADD key [GT] score member
        const grow = args[0] === "GT";
        const [score, member] = grow ? args.slice(1) : args;
        const z = of(sets, key);
        const had = z.get(member);
        if (!grow || had === undefined || Number(score) > had) z.set(member, Number(score));
        return had === undefined ? 1 : 0;
      }
      case "ZREM":
        return sets.get(key)?.delete(args[0]) ? 1 : 0;
      case "ZCARD":
        return sets.get(key)?.size ?? 0;
      case "ZSCORE": {
        const score = sets.get(key)?.get(args[0]);
        return score === undefined ? null : String(score);
      }
      case "ZREVRANK": {
        const at = best(key).findIndex(([m]) => m === args[0]);
        return at < 0 ? null : at;
      }
      case "ZRANGE":
        // ZRANGE key start stop REV WITHSCORES
        return best(key)
          .slice(Number(args[0]), Number(args[1]) + 1)
          .flatMap(([m, s]) => [m, String(s)]);
      default:
        throw new StoreError(`${name} is not known here`);
    }
  };

  return { secret: "development only", run: async (...commands) => commands.map(one) };
}

/**
 * The database of this copy, or null when none is set. In development the ranking then lives in the memory of
 * the process, so the game can be tried without one.
 */
export function store(): Store | null {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return redisStore(url, token);
  if (process.env.NODE_ENV === "production") return null;
  // One for all routes, which development loads as separate modules.
  const shared = globalThis as { agatePlay?: Store };
  return (shared.agatePlay ??= memoryStore());
}
