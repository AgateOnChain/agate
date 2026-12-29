import { Address } from "@/components/Address";
import Link from "@/components/Link";
import { IconGitHub, IconX } from "@/components/icons";
import tiles from "@/components/Tiles.module.css";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import { AGATE_ACCOUNTS, officialPlaces } from "@/lib/registry/official";
import styles from "./OfficialTiles.module.css";

const { github, x, contract } = officialPlaces();

/** As many beads as a Solana address usually has characters. */
const BEADS = Array.from({ length: 44 }, (_, i) => i);

/** The three places that speak for Agate. What does not exist yet says so. */
export function OfficialTiles() {
  const symbol = AGATE_TOKEN.symbol;
  return (
    <div className={styles.tiles}>
      <article className={`${tiles.tile} ${tiles.deep} ${styles.place}`}>
        <h3>
          <IconGitHub size={26} />
          GitHub
        </h3>
        <strong>{github.value ?? "Coming soon"}</strong>
        <p>
          {AGATE_ACCOUNTS.github.repository
            ? "The whole source, with every commit and every test."
            : github.value
              ? "The source code opens here soon."
              : "The source code opens here. Its account is named on this page first."}
        </p>
        {github.href && (
          <a className="btn btn-line" href={github.href} target="_blank" rel="noopener noreferrer">
            Open GitHub
          </a>
        )}
      </article>

      <article className={`${tiles.tile} ${tiles.sand} ${styles.place}`}>
        <h3>
          <IconX size={24} />
          Agate on X
        </h3>
        <strong>{x.value ?? "Coming soon"}</strong>
        <p>{x.value ? "News about Agate, and every new version." : "The account is not open yet. Its name is published here first."}</p>
        {x.href && (
          <a className="btn btn-line" href={x.href} target="_blank" rel="noopener noreferrer">
            Open X
          </a>
        )}
      </article>

      <article className={`${tiles.tile} ${tiles.brown} ${styles.place} ${styles.contract}`}>
        <h3>${symbol} contract address</h3>
        {contract.value ? (
          <div className={styles.address}>
            <Address value={contract.value} full noun="contract address" />
          </div>
        ) : (
          <>
            <strong>Coming soon</strong>
            <span className={styles.beads} aria-hidden="true">
              {BEADS.map((i) => (
                <i key={i} style={{ "--i": i } as React.CSSProperties} />
              ))}
            </span>
          </>
        )}
        <p>
          {contract.value
            ? "Compare every character with what your wallet shows. The same name with another address is not Agate."
            : `$${symbol} has not launched. The address is published here first, and whatever trades under this name today is not from Agate.`}
        </p>
        <Link className="btn btn-line" href="/treasury#real">
          Check an address
        </Link>
      </article>
    </div>
  );
}
