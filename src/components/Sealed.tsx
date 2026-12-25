"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "@/components/Link";
import { lastSent, onSent } from "@/lib/client/sent";
import styles from "./Sealed.module.css";

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(" ");

/** At the foot of what was looked up: what Agate itself got to see of it. */
export function SealedNote() {
  const sent = useSyncExternalStore(onSent, lastSent, () => null);
  if (!sent) return null;
  return (
    <aside className="page">
      <details className={styles.note}>
        <summary>
          <strong>What Agate saw:</strong> {sent.count === 1 ? "one sealed question" : `${sent.count.toLocaleString("en-US")} sealed questions`}, and no address.
        </summary>
        <div className={styles.opened}>
          <p>
            This is the last one, byte for byte. A partner opened it and answered, without being told who asked.{" "}
            <Link className="link" href="/docs/private-lookups">
              How that works, and what it does not hide
            </Link>
          </p>
          <pre tabIndex={0} aria-label="The last sealed question">
            {hex(sent.bytes)}
          </pre>
        </div>
      </details>
    </aside>
  );
}

/** One question, sealed in front of the reader. It is made for show and sent to no one. */
export function SealedExample({ question }: { question: string }) {
  const [bytes, setBytes] = useState<Uint8Array | null | undefined>(undefined);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let gone = false;
    import("@/lib/client/private")
      .then((p) => p.sealToShow(question))
      .catch(() => null)
      .then((made) => !gone && setBytes(made));
    return () => {
      gone = true;
    };
  }, [question, again]);

  return (
    <div className={styles.example}>
      <pre aria-hidden="true">{bytes ? hex(bytes) : bytes === null ? "This browser cannot seal a question on this page." : ""}</pre>
      <button type="button" className="btn btn-line" onClick={() => setAgain((n) => n + 1)}>
        Seal the same question again
      </button>
    </div>
  );
}
