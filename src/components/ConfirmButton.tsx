"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

interface Props {
  /** The button that starts it: "Clear watchlist". */
  label: string;
  /** The button that does it: "Yes, clear 3 addresses". */
  confirmLabel: string;
  /** The way out. */
  cancelLabel?: string;
  disabled?: boolean;
  onConfirm: () => void;
  /** Gets the focus afterwards when the first button can no longer take it. */
  after?: RefObject<HTMLElement | null>;
}

/*
 * A step that cannot be undone asks once before it happens.
 *
 * The buttons replace each other in place, so the focus has to be carried by
 * hand: it goes to the way out when the question opens, back to the first
 * button when the answer is no, and to `after` when the action has made the
 * first button unavailable. Escape answers no.
 */
export function ConfirmButton({ label, confirmLabel, cancelLabel = "Keep them", disabled, onConfirm, after }: Props) {
  const [asking, setAsking] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const settled = useRef(false);

  useEffect(() => {
    if (asking) {
      cancel.current?.focus();
      return;
    }
    if (!settled.current) return;
    settled.current = false;
    const first = trigger.current;
    if (first && !first.disabled) first.focus();
    else after?.current?.focus();
  }, [asking, after]);

  function close() {
    settled.current = true;
    setAsking(false);
  }

  if (!asking) {
    return (
      <button ref={trigger} type="button" className="btn btn-line btn-small" disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }

  return (
    <span
      role="group"
      aria-label={label}
      style={{ display: "contents" }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <button
        type="button"
        className="btn btn-primary btn-small"
        onClick={() => {
          onConfirm();
          close();
        }}
      >
        {confirmLabel}
      </button>
      <button ref={cancel} type="button" className="btn btn-quiet btn-small" onClick={close}>
        {cancelLabel}
      </button>
    </span>
  );
}
