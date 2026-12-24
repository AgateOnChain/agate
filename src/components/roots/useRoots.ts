"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { AccountResponse } from "@/app/api/account/[address]/route";
import { ApiFailure, getJson } from "@/lib/client/api";
import { joinNewest, LIVE, nextWait } from "@/lib/graph/live";
import type { Direction } from "@/lib/graph/model";
import { addCoverage, type Coverage } from "@/lib/solana/coverage";
import type { ActivityPage, ActivityTx, TokenInfo } from "@/lib/solana/fetch";
import type { AccountKind, ApiError, KnownLabel } from "@/lib/solana/types";

export interface Slice {
  address: string;
  direction: Direction;
  txs: ActivityTx[];
  cursor: string | null;
  status: "loading" | "ready" | "error";
  error?: ApiError["error"];
  /** What was read for this address over all its pages. Null until the first page is in. */
  coverage: Coverage | null;
  pages: number;
}

export interface Meta {
  kinds: Record<string, AccountKind | undefined>;
  ownerPrograms: Record<string, string | null | undefined>;
  labels: Record<string, KnownLabel>;
  tokens: Record<string, TokenInfo>;
  /**
   * Addresses in the loaded data that share their first and last characters with another one,
   * each with the others. Filled in by the explorer from everything it has read.
   */
  twins?: ReadonlyMap<string, readonly string[]>;
}

/** Transactions that came in while the page was open, as opposed to history that was loaded. */
export interface Arrived {
  /** Goes up with every look that brought something. */
  rev: number;
  /** What the latest such look brought. */
  sigs: ReadonlySet<string>;
  /** Looks that did not reach back to what was loaded, so transactions in between can be missing. */
  gaps: number;
  /** Looks in a row the provider refused. 0 while it answers. */
  refusals: number;
}

export interface RootsState {
  id: string;
  account: AccountResponse | null;
  accountStatus: "loading" | "ready" | "error";
  accountError?: ApiError["error"];
  slices: Slice[];
  meta: Meta;
  keyedProvider: boolean;
  fetchedAt: number | null;
  arrived: Arrived;
}

type Action =
  | { type: "reset"; id: string }
  | { type: "account"; account: AccountResponse }
  | { type: "accountError"; error: ApiError["error"] }
  | { type: "start"; address: string; direction: Direction }
  | { type: "loading"; address: string }
  | { type: "page"; address: string; page: ActivityPage }
  | { type: "newest"; address: string; pages: ActivityPage[] }
  | { type: "refused" }
  | { type: "fail"; address: string; error: ApiError["error"] }
  | { type: "remove"; address: string }
  | { type: "direction"; address: string; direction: Direction };

const NOTHING_ARRIVED: Arrived = { rev: 0, sigs: new Set(), gaps: 0, refusals: 0 };

const emptyMeta = (): Meta => ({ kinds: {}, ownerPrograms: {}, labels: {}, tokens: {} });

function initial(id: string): RootsState {
  return { id, account: null, accountStatus: "loading", slices: [], meta: emptyMeta(), keyedProvider: false, fetchedAt: null, arrived: NOTHING_ARRIVED };
}

/** What a page of activity says about the addresses in it, added to what is known. */
function learn(meta: Meta, p: ActivityPage): Meta {
  const kinds = { ...meta.kinds };
  const ownerPrograms = { ...meta.ownerPrograms };
  for (const [a, v] of Object.entries(p.accounts)) {
    kinds[a] = v.kind;
    ownerPrograms[a] = v.ownerProgram;
  }
  return { kinds, ownerPrograms, labels: { ...meta.labels, ...p.labels }, tokens: { ...meta.tokens, ...p.tokens } };
}

function reducer(state: RootsState, action: Action): RootsState {
  switch (action.type) {
    case "reset":
      return initial(action.id);
    case "account": {
      const a = action.account;
      return {
        ...state,
        account: a,
        accountStatus: "ready",
        keyedProvider: a.keyedProvider,
        meta: {
          ...state.meta,
          kinds: { ...state.meta.kinds, [a.account.address]: a.account.kind },
          ownerPrograms: { ...state.meta.ownerPrograms, [a.account.address]: a.account.ownerProgram },
          labels: { ...state.meta.labels, ...a.labels },
          tokens: { ...state.meta.tokens, ...a.tokens },
        },
      };
    }
    case "accountError":
      return { ...state, accountStatus: "error", accountError: action.error };
    case "start":
      if (state.slices.some((s) => s.address === action.address)) return state;
      return {
        ...state,
        slices: [
          ...state.slices,
          { address: action.address, direction: action.direction, txs: [], cursor: null, status: "loading", coverage: null, pages: 0 },
        ],
      };
    case "loading":
      return { ...state, slices: state.slices.map((s) => (s.address === action.address ? { ...s, status: "loading", error: undefined } : s)) };
    case "page": {
      const p = action.page;
      return {
        ...state,
        keyedProvider: p.keyedProvider,
        fetchedAt: p.fetchedAt,
        meta: learn(state.meta, p),
        slices: state.slices.map((s) => {
          if (s.address !== action.address) return s;
          const seen = new Set(s.txs.map((t) => t.sig));
          return {
            ...s,
            txs: [...s.txs, ...p.txs.filter((t) => !seen.has(t.sig))],
            cursor: p.cursor,
            status: "ready",
            coverage: addCoverage(s.coverage, p.coverage),
            pages: s.pages + 1,
          };
        }),
      };
    }
    case "newest": {
      const slice = state.slices.find((s) => s.address === action.address);
      const fetchedAt = Math.max(state.fetchedAt ?? 0, action.pages[0].fetchedAt);
      const joined = slice && joinNewest(slice.txs, action.pages.flatMap((p) => p.txs));
      const answered = state.arrived.refusals === 0 ? state.arrived : { ...state.arrived, refusals: 0 };
      // Nothing new: only the time of the reading changes, so nothing is drawn or laid out again.
      if (!joined || joined.added.length === 0) return { ...state, fetchedAt, arrived: answered };
      return {
        ...state,
        fetchedAt,
        meta: action.pages.reduce(learn, state.meta),
        slices: state.slices.map((s) => (s === slice ? { ...s, txs: joined.txs } : s)),
        arrived: { rev: state.arrived.rev + 1, sigs: new Set(joined.added), gaps: state.arrived.gaps + Number(joined.gap), refusals: 0 },
      };
    }
    case "refused":
      return { ...state, arrived: { ...state.arrived, refusals: state.arrived.refusals + 1 } };
    case "fail":
      return { ...state, slices: state.slices.map((s) => (s.address === action.address ? { ...s, status: "error", error: action.error } : s)) };
    case "remove":
      return { ...state, slices: state.slices.filter((s, i) => i === 0 || s.address !== action.address) };
    case "direction":
      return { ...state, slices: state.slices.map((s) => (s.address === action.address ? { ...s, direction: action.direction } : s)) };
  }
}

/** How much history is read without being asked. More can always be loaded by hand. */
const AUTO_TARGET = { public: 36, keyed: 96 };
export const MAX_EXPANSIONS = 10;

const toError = (err: unknown): ApiError["error"] =>
  err instanceof ApiFailure
    ? { code: err.code, message: err.message, retryAfter: err.retryAfter }
    : { code: "PROVIDER_ERROR", message: "Something went wrong while loading this address." };

/**
 * An address and its activity: the first pages by themselves, more on request, and further addresses
 * the reader opens. While `live` is true the newest page of the address is read again from time to
 * time, once its history is in, and what is new joins the rest.
 */
export function useRoots(id: string, live = false) {
  const [state, dispatch] = useReducer(reducer, id, initial);
  const abort = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  /** When the newest page was last asked for. */
  const lastLook = useRef(0);

  const loadPage = useCallback(async (address: string, opts: { first?: boolean; kind?: AccountKind; cursor?: string } = {}) => {
    const signal = abort.current?.signal;
    const slice = stateRef.current.slices.find((s) => s.address === address);
    const params = new URLSearchParams();
    if (opts.first) {
      params.set("limit", String(LIVE.page));
      lastLook.current = Date.now();
    }
    const cursor = opts.cursor ?? slice?.cursor;
    if (cursor && !opts.first) params.set("cursor", cursor);
    params.set("kind", opts.kind ?? stateRef.current.meta.kinds[address] ?? "wallet");
    try {
      const page = await getJson<ActivityPage>(`/api/account/${address}/activity?${params}`, signal);
      if (signal?.aborted) return null;
      dispatch({ type: "page", address, page });
      return page;
    } catch (err) {
      if ((err as Error).name === "AbortError") return null;
      dispatch({ type: "fail", address, error: toError(err) });
      return null;
    }
  }, []);

  // Load the account, then its history page by page so the network grows as data arrives.
  useEffect(() => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    dispatch({ type: "reset", id });

    (async () => {
      let account: AccountResponse;
      try {
        account = await getJson<AccountResponse>(`/api/account/${id}`, controller.signal);
      } catch (err) {
        if ((err as Error).name !== "AbortError") dispatch({ type: "accountError", error: toError(err) });
        return;
      }
      if (controller.signal.aborted) return;
      dispatch({ type: "account", account });
      const kind = account.account.kind;
      if (kind === "program" || kind === "token-account") return; // no history view for these
      dispatch({ type: "start", address: id, direction: "all" });

      let loaded = 0;
      let page = await loadPage(id, { first: true, kind });
      while (page && !controller.signal.aborted) {
        loaded += page.txs.length;
        const target = page.keyedProvider ? AUTO_TARGET.keyed : AUTO_TARGET.public;
        if (!page.cursor || loaded >= target || page.txs.length === 0) break;
        dispatch({ type: "loading", address: id });
        page = await loadPage(id, { kind, cursor: page.cursor });
      }
    })();

    return () => controller.abort();
  }, [id, loadPage]);

  // Something to add to, and nothing else being read for it: then the newest page is looked at again and again.
  const focus = state.slices[0];
  const looking = live && !!focus && focus.status === "ready" && focus.pages > 0;
  useEffect(() => {
    if (!looking) return;
    const controller = new AbortController();
    const ask = (params: Record<string, string>) =>
      getJson<ActivityPage>(`/api/account/${id}/activity?${new URLSearchParams({ ...params, kind: stateRef.current.meta.kinds[id] ?? "wallet" })}`, controller.signal, 0);
    let refusals = 0;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      lastLook.current = Date.now();
      let asked = 0;
      try {
        const pages = [await ask({ limit: String(LIVE.page) })];
        const loaded = stateRef.current.slices[0]?.txs ?? [];
        // More happened than one page holds: read on until it meets what is loaded, within limits.
        while (pages.length <= LIVE.catchUp && joinNewest(loaded, pages.flatMap((p) => p.txs)).gap) {
          const cursor = pages[pages.length - 1].cursor;
          if (!cursor) break;
          pages.push(await ask({ cursor }));
        }
        if (controller.signal.aborted) return;
        refusals = 0;
        dispatch({ type: "newest", address: id, pages });
      } catch (err) {
        if (controller.signal.aborted) return;
        refusals += 1;
        asked = err instanceof ApiFailure ? (err.retryAfter ?? 0) : 0;
        dispatch({ type: "refused" });
      }
      timer = setTimeout(look, nextWait(refusals, asked));
    };
    // After a pause the first look comes soon, but never sooner than the usual time after the last one.
    timer = setTimeout(look, Math.max(1200, lastLook.current + LIVE.every - Date.now()));
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, looking]);

  const expand = useCallback(
    (address: string, direction: Direction) => {
      const s = stateRef.current;
      const existing = s.slices.find((x) => x.address === address);
      if (existing) {
        if (existing.direction !== direction) dispatch({ type: "direction", address, direction });
        return true;
      }
      if (s.slices.length >= MAX_EXPANSIONS) return false;
      dispatch({ type: "start", address, direction });
      // The slice exists in state after this tick.
      queueMicrotask(() => void loadPage(address, { kind: s.meta.kinds[address] }));
      return true;
    },
    [loadPage],
  );

  const loadMore = useCallback(
    (address: string) => {
      dispatch({ type: "loading", address });
      void loadPage(address);
    },
    [loadPage],
  );

  const retry = useCallback(
    (address: string) => {
      const slice = stateRef.current.slices.find((s) => s.address === address);
      dispatch({ type: "loading", address });
      void loadPage(address, { first: !slice || slice.pages === 0 });
    },
    [loadPage],
  );

  const collapse = useCallback((address: string) => dispatch({ type: "remove", address }), []);

  return { state, expand, collapse, loadMore, retry };
}
