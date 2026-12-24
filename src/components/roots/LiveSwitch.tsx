import type { Arrived } from "./useRoots";
import styles from "./RootsExplorer.module.css";

/** Turns the watch for new transactions on and off, and says how it is going. */
export function LiveSwitch({ on, held, arrived, onChange }: { on: boolean; held: boolean; arrived: Arrived; onChange: (on: boolean) => void }) {
  const waits = on && !held && arrived.refusals > 1;
  return (
    <button
      type="button"
      className={styles.live}
      aria-pressed={on}
      data-on={(on && !held && !waits) || undefined}
      onClick={() => onChange(!on)}
      title={
        !on
          ? "New transactions are not added. Press to add them as they are finalized."
          : held
            ? "New transactions wait until all transfers are shown again."
            : waits
              ? "The provider is busy. Agate keeps trying, with longer pauses."
              : "New transactions are added as they are finalized. Press to stop."
      }
    >
      <i aria-hidden="true" />
      {on ? (held ? "Live, on hold" : waits ? "Live, provider busy" : "Live") : "Live is off"}
    </button>
  );
}
