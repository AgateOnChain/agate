"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useOpen } from "@/lib/client/look";
import { useMedia } from "@/lib/client/media";
import { addRecent, getRecent, onStorage, type SavedItem } from "@/lib/client/storage";
import { lookHref } from "@/lib/look";
import type { TrendingToken } from "@/lib/market/trending";
import { matchTrending } from "@/lib/market/view";
import { projectByMint } from "@/lib/registry/projects";
import { shortAddress } from "@/lib/solana/format";
import { detectInput } from "@/lib/solana/validate";
import { IconSearch } from "./icons";
import { useTrendingTokens } from "./projects/useTrending";
import styles from "./SearchBox.module.css";

interface Option {
  key: string;
  title: string;
  hint: string;
  href: string;
  save?: Omit<SavedItem, "at">;
}

const EMPTY: SavedItem[] = [];
let recentCache: { raw: string; list: SavedItem[] } = { raw: "", list: EMPTY };
function recentSnapshot(): SavedItem[] {
  const list = getRecent();
  const raw = JSON.stringify(list);
  if (raw !== recentCache.raw) recentCache = { raw, list };
  return recentCache.list;
}

/** What the field asks for, in as many words as the field has room for, so the hint is never cut off. */
const HINT = { wide: "Wallet, token mint or transaction signature", phone: "Wallet, mint or signature", narrow: "Address or signature" };

/** A token trading this hour. Its name is whatever it calls itself, so the hint carries the mint. */
const trendingOption = (t: TrendingToken): Option => ({
  key: "t" + t.mint,
  title: t.name,
  hint: `${t.symbol}, ${shortAddress(t.mint)}`,
  href: lookHref(t.mint, "address"),
  save: { id: t.mint, kind: "address", label: t.name },
});

interface Props {
  variant?: "hero" | "nav" | "page";
  autoFocus?: boolean;
  /** Listens for the "/" and Cmd/Ctrl+K shortcuts. Give this to one search box per page. */
  shortcut?: boolean;
  placeholder?: string;
}

export function SearchBox({ variant = "page", autoFocus, shortcut, placeholder }: Props) {
  const openPage = useOpen();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  // Read once the field is first opened, so a page nobody searches on asks for nothing.
  const [asked, setAsked] = useState(false);
  const trending = useTrendingTokens(asked);
  const recent = useSyncExternalStore(onStorage, recentSnapshot, () => EMPTY);
  const phone = useMedia("(max-width: 540px)");
  const narrow = useMedia("(max-width: 430px)");

  const options = useMemo<Option[]>(() => {
    const d = detectInput(value);
    if (d.kind === "address") {
      const project = projectByMint(d.value);
      return [
        {
          key: d.value,
          title: project ? `${project.name} token` : `Open ${shortAddress(d.value, 6, 6)}`,
          hint: project ? "Published by Agate" : "Address",
          href: lookHref(d.value, "address"),
          save: { id: d.value, kind: "address", ...(project ? { label: project.name } : {}) },
        },
      ];
    }
    if (d.kind === "signature") {
      return [
        {
          key: d.value,
          title: `Open transaction ${shortAddress(d.value, 6, 6)}`,
          hint: "Signature",
          href: lookHref(d.value, "signature"),
          save: { id: d.value, kind: "signature" },
        },
      ];
    }
    if (d.kind === "name") {
      return matchTrending(trending, d.value).map(trendingOption);
    }
    if (d.kind === "empty") {
      const recents: Option[] = recent.slice(0, 4).map((r) => ({
        key: "r" + r.id,
        title: r.label ?? shortAddress(r.id, 6, 6),
        hint: r.kind === "signature" ? "Recent transaction" : "Recent",
        href: lookHref(r.id, r.kind),
        save: { id: r.id, kind: r.kind, ...(r.label ? { label: r.label } : {}) },
      }));
      const hot = trending.slice(0, 5).map(trendingOption);
      return [...recents, ...hot.filter((o) => !recents.some((r) => r.href === o.href))];
    }
    return [];
  }, [value, recent, trending]);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open]);

  function go(option: Option) {
    if (option.save) addRecent(option.save);
    setOpen(false);
    setValue("");
    setError(null);
    inputRef.current?.blur();
    openPage(option.href);
  }

  function submit() {
    if (active >= 0 && options[active]) return go(options[active]);
    const d = detectInput(value);
    if (d.kind === "empty") {
      setError("Paste a Solana address, a token mint or a transaction signature.");
      return;
    }
    if (d.kind === "invalid") {
      setError(d.reason ?? "This input cannot be read.");
      return;
    }
    if (options[0]) return go(options[0]);
    setError("No token trending this hour has that name. Many tokens can share one, so paste the mint address.");
  }

  const expanded = open && options.length > 0;
  const emptyHeading = value.trim() === "" && expanded;

  return (
    <form
      ref={wrapRef}
      role="search"
      // The field in the bar stands on every page, often above another one. The name tells them apart.
      aria-label={variant === "nav" ? "Site" : "Open an address"}
      className={[styles.box, styles[variant], expanded ? styles.open : ""].join(" ")}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onBlur={(e) => {
        // Focus moved on, by keyboard or otherwise: the suggestions close, as they do on a click elsewhere.
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setOpen(false);
        setActive(-1);
      }}
    >
      <label className={styles.field}>
        <span className="visually-hidden">Search an address, token mint or transaction signature</span>
        <IconSearch className={styles.icon} size={variant === "hero" ? 18 : 16} />
        <input
          ref={inputRef}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            setValue(e.target.value);
            setActive(-1);
            setError(null);
            setOpen(true);
          }}
          onFocus={() => {
            setAsked(true);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((i) => (options.length ? (i + 1) % options.length : -1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (options.length ? (i <= 0 ? options.length - 1 : i - 1) : -1));
            } else if (e.key === "Escape") {
              if (open) e.preventDefault();
              setOpen(false);
              setActive(-1);
            }
          }}
          placeholder={placeholder ?? (variant === "nav" ? "Search wallet or token" : narrow ? HINT.narrow : phone ? HINT.phone : HINT.wide)}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${listId}-error` : undefined}
        />
        {variant === "nav" ? (
          <kbd className={styles.kbd} aria-hidden="true">
            /
          </kbd>
        ) : (
          <button type="submit" className={`btn btn-primary ${styles.submit}`}>
            Explore
          </button>
        )}
      </label>

      <div className={styles.panel} aria-hidden={!expanded}>
        <div className={styles.panelInner}>
          {emptyHeading && <p className={styles.heading}>{!recent.length ? "Trending this hour" : trending.length ? "Recent in this browser, and trending this hour" : "Recent in this browser"}</p>}
          <ul id={listId} role="listbox" aria-label="Suggestions" className={styles.list}>
            {options.map((o, i) => (
              <li
                key={o.key}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? styles.active : undefined}
                onPointerMove={() => setActive(i)}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => go(o)}
              >
                <span className={styles.optTitle}>{o.title}</span>
                <span className={styles.optHint}>{o.hint}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <p id={`${listId}-error`} className={styles.error} role="alert">
        {error}
      </p>
    </form>
  );
}
