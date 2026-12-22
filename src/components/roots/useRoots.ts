"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import type { AccountResponse } from "@/app/api/account/[address]/route";
import { ApiFailure, getJson } from "@/lib/client/api";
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

export interface RootsState {
  id: string;
  account: AccountResponse | null;
  accountStatus: "loading" | "ready" | "error";
  accountError?: ApiError["error"];
  slices: Slice[];
  meta: Meta;
  keyedProvider: boolean;
  fetchedAt: number | null;
}

type Action =
  | { type: "reset"; id: string }
  | { type: "account"; account: AccountResponse }
  | { type: "accountError"; error: ApiError["error"] }
  | { type: "start"; address: string; direction: Direction }
  | { type: "loading"; address: string }
  | { type: "page"; address: string; page: ActivityPage }
  | { type: "fail"; address: string; error: ApiError["error"] }
  | { type: "remove"; address: string }
  | { type: "direction"; address: string; direction: Direction };

const emptyMeta = (): Meta => ({ kinds: {}, ownerPrograms: {}, labels: {}, tokens: {} });

function initial(id: string): RootsState {
  return { id, account: null, accountStatus: "loading", slices: [], meta: emptyMeta(), keyedProvider: false, fetchedAt: null };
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
      const kinds = { ...state.meta.kinds };
      const ownerPrograms = { ...state.meta.ownerPrograms };
      for (const [a, v] of Object.entries(p.accounts)) {
        kinds[a] = v.kind;
        ownerPrograms[a] = v.ownerProgram;
      }
      return {
        ...state,
        keyedProvider: p.keyedProvider,
        fetchedAt: p.fetchedAt,
        meta: { kinds, ownerPrograms, labels: { ...state.meta.labels, ...p.labels }, tokens: { ...state.meta.tokens, ...p.tokens } },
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

export function useRoots(id: string) {
  const [state, dispatch] = useReducer(reducer, id, initial);
  const abort = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });

  const loadPage = useCallback(async (address: string, opts: { first?: boolean; kind?: AccountKind; cursor?: string } = {}) => {
    const signal = abort.current?.signal;
    const slice = stateRef.current.slices.find((s) => s.address === address);
    const params = new URLSearchParams();
    if (opts.first) params.set("limit", "12");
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
