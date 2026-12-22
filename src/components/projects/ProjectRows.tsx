import Link from "next/link";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import { PROJECTS, type Project } from "@/lib/registry/projects";
import { shortAddress } from "@/lib/solana/format";
import styles from "./ProjectRows.module.css";

/** What Agate can read for a project, in a few words. */
function reads(p: Project): string {
  const wallets = p.wallets?.length ?? 0;
  if (p.treasury && wallets) return `Mint, supply, ${wallets} published wallets and their treasury activity`;
  if (wallets) return `Mint, supply and ${wallets} published wallets`;
  return "Mint and supply. No wallets published.";
}

/**
 * Listed projects as rows on one surface. Agate's own token leads the list:
 * as a row without a link while it does not exist, as an ordinary project once it does.
 */
export function ProjectRows({ limit }: { limit?: number }) {
  const launched = Boolean(AGATE_TOKEN.launch);
  const projects = limit ? PROJECTS.slice(0, launched ? limit : limit - 1) : PROJECTS;
  return (
    <ul className={styles.list}>
      {!launched && (
        <li>
          <Link href="/treasury" className={styles.row}>
            <span className={styles.name}>
              {AGATE_TOKEN.name}
              <span className="mono">${AGATE_TOKEN.symbol}</span>
            </span>
            <span className={styles.what}>
              {AGATE_TOKEN.summary}
              <small>No contract address exists yet.</small>
            </span>
            <span className={styles.reads}>Nothing to read until the token exists.</span>
            <span className={`chip ${styles.state}`}>Not launched</span>
          </Link>
        </li>
      )}
      {projects.map((p) => (
        <li key={p.slug}>
          <Link href={`/projects/${p.slug}`} className={styles.row}>
            <span className={styles.name}>
              {p.name}
              <span className="mono">${p.symbol}</span>
            </span>
            <span className={styles.what}>
              {p.summary}
              <small>
                Mint <span className="mono">{shortAddress(p.mint)}</span>, launched on {p.venue}
              </small>
            </span>
            <span className={styles.reads}>{reads(p)}</span>
            <span className={`btn btn-line btn-small ${styles.state}`}>Open</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
