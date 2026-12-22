"use client";

import { useCallback, useEffect, useReducer, useRef } from "react";
import { ApiFailure, getJson } from "@/lib/client/api";
import { addCoverage } from "@/lib/solana/coverage";
import type { ActivityPage, ActivityTx } from "@/lib/solana/fetch";
import type { ApiError } from "@/lib/solana/types";
import type { Meta } from "../roots/useRoots";

export interface History {
  address: string;
  txs: ActivityTx[];
  cursor: string | null;
  status: "waiting" | "loading" | "ready" | "error";
  error?: ApiError["error"];
  pages: number;
  /** Token accounts the wallet has, from the first page. Null when they could not be listed. */
  tokenAccounts: number | null;
  /** How many of their histories were read. */
  tokenAccountsScanned: number;
  /** Transactions the provider listed but did not return, over all pages. They are missing from every total. */
  unavailable: number;
}

export interface HistoriesState {
  key: string;
  histories: Record<string, History>;
  meta: Meta;
  keyedProvider: boolean;
  fetchedAt: number | null;
  /** True while pages are being read without the reader having asked for more. */
  reading: boolean;
}

type Action =
  | { type: "reset"; key: string; wallets: readonly string[] }
  | { type: "reading"; value: boolean }
  | { type: "loading"; address: string }
  | { type: "page"; address: string; page: ActivityPage }
  | { type: "fail"; address: string; error: ApiError["error"] };

function initial(key: string, wallets: readonly string[]): HistoriesState {
  const histories: Record<string, History> = {};
  for (const address of wallets) {
    histories[address] = { address, txs: [], cursor: null, status: "waiting", pages: 0, tokenAccounts: 0, tokenAccountsScanned: 0, unavailable: 0 };
  }
  return { key, histories, meta: { kinds: {}, ownerPrograms: {}, labels: {}, tokens: {} }, keyedProvider: false, fetchedAt: null, reading: wallets.length > 0 };
}

function reducer(state: HistoriesState, action: Action): HistoriesState {
  switch (action.type) {
    case "reset":
      return initial(action.key, action.wallets);
    case "reading":
      return state.reading === action.value ? state : { ...state, reading: action.value };
    case "loading": {
      const h = state.histories[action.address];
      if (!h) return state;
      return { ...state, histories: { ...state.histories, [action.address]: { ...h, status: "loading", error: undefined } } };
    }
    case "page": {
      const h = state.histories[action.address];
      if (!h) return state;
      const p = action.page;
      const kinds = { ...state.meta.kinds };
      const ownerPrograms = { ...state.meta.ownerPrograms };
      for (const [a, v] of Object.entries(p.accounts)) {
        kinds[a] = v.kind;
        ownerPrograms[a] = v.ownerProgram;
      }
      const seen = new Set(h.txs.map((t) => t.sig));
      const read = addCoverage(
        h.pages === 0 ? null : { tokenAccounts: h.tokenAccounts, tokenAccountsScanned: h.tokenAccountsScanned, unavailable: h.unavailable },
        p.coverage,
      );
      return {
        ...state,
        keyedProvider: p.keyedProvider,
        fetchedAt: p.fetchedAt,
        meta: { kinds, ownerPrograms, labels: { ...state.meta.labels, ...p.labels }, tokens: { ...state.meta.tokens, ...p.tokens } },
        histories: {
          ...state.histories,
          [action.address]: {
            ...h,
            txs: [...h.txs, ...p.txs.filter((t) => !seen.has(t.sig))],
            cursor: p.cursor,
            status: "ready",
            pages: h.pages + 1,
            tokenAccounts: read.tokenAccounts,
            tokenAccountsScanned: read.tokenAccountsScanned,
            unavailable: read.unavailable,
          },
        },
      };
    }
    case "fail": {
      const h = state.histories[action.address];
      if (!h) return state;
      return { ...state, histories: { ...state.histories, [action.address]: { ...h, status: "error", error: action.error } } };
    }
  }
}

const toError = (err: unknown): ApiError["error"] =>
  err instanceof ApiFailure
    ? { code: err.code, message: err.message, retryAfter: err.retryAfter }
    : { code: "PROVIDER_ERROR", message: "Something went wrong while loading this wallet." };

/** Transactions read across all wallets before the reader asks for more, and how many each further request adds. */
const BUDGET = { public: { first: 100, more: 60 }, keyed: { first: 320, more: 240 } };

/** A wallet has nothing older to load once a page came back without a cursor. */
export const isExhausted = (h: History) => h.pages > 0 && h.cursor === null;

/**
 * Reads the recent history of several wallets, one page at a time.
 *
 * The page after the first always goes to the wallet whose loaded history reaches back the least,
 * because the stretch all wallets cover is what can be compared, and that wallet is what limits it.
 * The provider is never asked for two pages at once.
 */
export function useHistories(wallets: readonly string[]) {
  const key = wallets.join(",");
  const [state, dispatch] = useReducer(reducer, null, () => initial(key, wallets));
  const stateRef = useRef(state);
  const run = useRef<{ controller: AbortController; target: number; active: boolean } | null>(null);
  useEffect(() => {
    stateRef.current = state;
  });

  /** Reads pages until `target` transactions are loaded, a page fails, or nothing older is left. */
  const extend = useCallback(async (list: readonly string[], controller: AbortController) => {
    const job = run.current;
    if (!job || job.controller !== controller || job.active) return;
    job.active = true;
    dispatch({ type: "reading", value: true });

    // Loaded so far, tracked here because React state lags behind the requests.
    const progress = new Map(
      list.map((address) => {
        const h = stateRef.current.histories[address];
        const oldest = h?.txs.length ? Math.min(...h.txs.map((t) => t.slot)) : null;
        return [address, { loaded: h?.txs.length ?? 0, cursor: h?.cursor ?? null, pages: h?.pages ?? 0, oldest, failed: false }];
      }),
    );

    while (!controller.signal.aborted) {
      const open = list.filter((a) => {
        const p = progress.get(a)!;
        return !p.failed && !(p.pages > 0 && p.cursor === null);
      });
      if (open.length === 0) break;
      const unread = open.find((a) => progress.get(a)!.pages === 0);
      const total = [...progress.values()].reduce((n, p) => n + p.loaded, 0);
      if (!unread && total >= job.target) break;
      // First every wallet once, then whichever one limits the common stretch.
      const address = unread ?? open.reduce((a, b) => ((progress.get(a)!.oldest ?? Infinity) >= (progress.get(b)!.oldest ?? Infinity) ? a : b));
      const p = progress.get(address)!;

      const params = new URLSearchParams({ kind: "wallet" });
      if (p.cursor) params.set("cursor", p.cursor);
      else params.set("limit", "12");
      dispatch({ type: "loading", address });
      try {
        const page = await getJson<ActivityPage>(`/api/account/${address}/activity?${params}`, controller.signal);
        if (controller.signal.aborted) break;
        dispatch({ type: "page", address, page });
        if (page.keyedProvider && job.target === BUDGET.public.first) job.target = BUDGET.keyed.first;
        p.pages += 1;
        p.loaded += page.txs.length;
        p.cursor = page.cursor;
        for (const tx of page.txs) if (p.oldest === null || tx.slot < p.oldest) p.oldest = tx.slot;
        // A page without transactions and with a cursor would loop forever: treat it as the end.
        if (page.txs.length === 0) p.cursor = null;
      } catch (err) {
        if ((err as Error).name === "AbortError") break;
        dispatch({ type: "fail", address, error: toError(err) });
        p.failed = true;
        break;
      }
    }

    job.active = false;
    if (!controller.signal.aborted) dispatch({ type: "reading", value: false });
  }, []);

  useEffect(() => {
    run.current?.controller.abort();
    const controller = new AbortController();
    const list = key ? key.split(",") : [];
    run.current = { controller, target: BUDGET.public.first, active: false };
    dispatch({ type: "reset", key, wallets: list });
    // The reducer has to see the reset before progress is read from it.
    const start = setTimeout(() => void extend(list, controller), 0);
    return () => {
      clearTimeout(start);
      controller.abort();
    };
  }, [key, extend]);

  /** Reads further back: more pages for whichever wallet limits the common stretch. Also retries after a failure. */
  const loadOlder = useCallback(() => {
    const job = run.current;
    if (!job || job.active) return;
    const s = stateRef.current;
    const loaded = Object.values(s.histories).reduce((n, h) => n + h.txs.length, 0);
    const failed = Object.values(s.histories).some((h) => h.status === "error");
    if (!failed) job.target = loaded + (s.keyedProvider ? BUDGET.keyed.more : BUDGET.public.more);
    void extend(key ? key.split(",") : [], job.controller);
  }, [key, extend]);

  // After a reset the reducer state can lag one render behind the wallets asked for.
  const current = state.key === key ? state : initial(key, key ? key.split(",") : []);
  return { state: current, loadOlder };
}
