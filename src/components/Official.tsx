import Link from "@/components/Link";
import { AGATE_TOKEN } from "@/lib/registry/agate";
import { officialPlaces } from "@/lib/registry/official";
import { shortAddress } from "@/lib/solana/format";
import { IconGitHub, IconX } from "./icons";
import styles from "./Official.module.css";

/** The section of the home page that explains the three places. */
export const OFFICIAL_HREF = "/#official";

const { github, x, contract } = officialPlaces();

function AccountIcon({ label, href, children }: { label: string; href: string | null; children: React.ReactNode }) {
  if (!href) {
    return (
      <Link href={OFFICIAL_HREF} className={styles.icon} aria-label={`Agate on ${label}, coming soon`} title={`${label}: coming soon`}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} className={styles.icon} target="_blank" rel="noopener noreferrer" aria-label={`Agate on ${label}`} title={label}>
      {children}
    </a>
  );
}

/** GitHub, X and the contract address in one row, for the header, the side column and the menu. */
export function OfficialRow({ className }: { className?: string }) {
  return (
    <div className={[styles.row, className].filter(Boolean).join(" ")}>
      <Link href={contract.href ?? OFFICIAL_HREF} className={styles.contract}>
        <span className="visually-hidden">${AGATE_TOKEN.symbol} contract address: </span>
        <b aria-hidden="true">CA</b>
        {contract.value ? <span className="exact">{shortAddress(contract.value)}</span> : <span>Coming soon</span>}
      </Link>
      <AccountIcon label="GitHub" href={github.href}>
        <IconGitHub size={18} />
      </AccountIcon>
      <AccountIcon label="X" href={x.href}>
        <IconX size={16} />
      </AccountIcon>
    </div>
  );
}
