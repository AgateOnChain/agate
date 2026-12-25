import { SearchBox } from "./SearchBox";
import styles from "./Sheet.module.css";

/** Shown when a page that opens an address or a transaction was asked for neither. */
export function NothingOpen({ title, text }: { title: string; text: string }) {
  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <h1 className="t-section">{title}</h1>
        <p className="t-lead">{text}</p>
      </header>
      <div className={styles.search}>
        <SearchBox variant="page" />
      </div>
    </div>
  );
}
