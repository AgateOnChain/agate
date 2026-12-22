import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Address } from "@/components/Address";
import { ProjectSupply } from "@/components/projects/ProjectSupply";
import styles from "@/components/Sheet.module.css";
import { projectBySlug, PROJECTS, treasuryHref, type Provenance } from "@/lib/registry/projects";

export function generateStaticParams() {
  return PROJECTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/projects/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const project = projectBySlug(slug);
  if (!project) return { title: "Project" };
  return {
    title: project.name,
    description: `${project.name} (${project.symbol}) on Agate: the mint checked on chain, its supply read live, and the wallets the project has published. A listing is not an endorsement.`,
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-22" as "22 Dec 2026". */
function day(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

function From({ provenance }: { provenance: Provenance }) {
  return (
    <dd className={styles.from}>
      <span className={provenance.basis === "chain" ? "chip chip-in" : "chip"}>{provenance.basis === "chain" ? "On-chain" : "Stated"}</span>
      {provenance.source}
    </dd>
  );
}

async function Project({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const project = projectBySlug(slug);
  if (!project) notFound();
  const wallets = project.wallets ?? [];

  return (
    <div className={`page ${styles.sheet}`}>
      <header className={styles.head}>
        <div>
          <p className={styles.kind}>
            <span className="chip chip-in">Mint checked {day(project.checkedOn)}</span>
            <span className="chip mono">${project.symbol}</span>
          </p>
          <h1 className="t-section">{project.name}</h1>
        </div>
        <div>
          <p className="t-lead">{project.summary}</p>
          <p className={styles.actions}>
            <Link className="btn btn-primary" href={`/roots/${project.mint}`}>
              Explore the mint
            </Link>
            {project.treasury && wallets.length > 0 && (
              <Link className="btn btn-line" href={treasuryHref(project)}>
                Treasury reading
              </Link>
            )}
            <a className="btn btn-quiet" href={project.site} target="_blank" rel="noreferrer">
              {new URL(project.site).hostname}
            </a>
          </p>
        </div>
      </header>

      <section aria-labelledby="token-title" className={styles.section}>
        <h2 id="token-title" className={styles.title}>
          Token
        </h2>
        <dl className={styles.facts}>
          <div>
            <dt>Mint address</dt>
            <dd>
              <Address value={project.mint} full />
            </dd>
            <From provenance={project.provenance.mint} />
          </div>
          <div>
            <dt>Token program</dt>
            <dd>{project.tokenProgram === "token-2022" ? "Token-2022" : "SPL Token"}</dd>
            <From provenance={{ basis: "chain", source: "The program that owns the mint account." }} />
          </div>
          <div>
            <dt>Decimals</dt>
            <dd className="num">{project.decimals}</dd>
            <From provenance={{ basis: "chain", source: "Read from the mint account." }} />
          </div>
          <div>
            <dt>Launched on</dt>
            <dd>{project.venue}</dd>
            <From provenance={{ basis: "project", source: "As the project states it, or as the mint address shows." }} />
          </div>
          <div>
            <dt>What it is</dt>
            <dd>{project.summary}</dd>
            <From provenance={project.provenance.summary} />
          </div>
        </dl>
      </section>

      <section aria-labelledby="supply-title" className={styles.section}>
        <h2 id="supply-title" className={styles.title}>
          Supply
        </h2>
        <ProjectSupply
          mint={project.mint}
          decimals={project.decimals}
          symbol={project.symbol}
          name={project.name}
          wallets={wallets.map((w) => ({ address: w.address, role: w.role }))}
          creation={project.creationSupply ? { amount: project.creationSupply.amount, source: project.creationSupply.provenance.source } : undefined}
        />
      </section>

      <section aria-labelledby="wallets-title" className={styles.section}>
        <h2 id="wallets-title" className={styles.title}>
          Published wallets
        </h2>
        {wallets.length ? (
          <>
            <ul className={styles.links}>
              {wallets.map((w) => (
                <li key={w.address}>
                  <Link href={`/roots/${w.address}`}>
                    <strong>{w.role}</strong>
                    <span>Stated at {w.provenance.source}</span>
                    <small className="mono">{w.address.slice(0, 6)}…{w.address.slice(-6)}</small>
                  </Link>
                </li>
              ))}
            </ul>
            <p className={styles.note}>
              The roles are stated by {project.name}. Agate reads what each wallet did and has not verified who controls it.
            </p>
          </>
        ) : (
          <p className={styles.note}>
            {project.name} has not published any wallets that Agate knows of. Its mint can still be explored like any other address.
          </p>
        )}
      </section>

      {project.statedPolicy && (
        <section aria-labelledby="policy-title" className={styles.section}>
          <h2 id="policy-title" className={styles.title}>
            What the project says it does with its funds
          </h2>
          <div className={styles.prose}>
            <p>
              <strong>{project.statedPolicy.text}</strong>
            </p>
            <p>Source: {project.statedPolicy.provenance.source}. This is the project&apos;s own statement. Agate sets it next to what the wallets did and does not judge either.</p>
          </div>
          {project.treasury && wallets.length > 0 && (
            <p className={styles.actions}>
              <Link className="btn btn-line" href={treasuryHref(project)}>
                Open the treasury reading
              </Link>
            </p>
          )}
        </section>
      )}

      <p className={styles.note}>
        Mint checked on chain on {day(project.checkedOn)}. A listing is not an endorsement, a rating or a partnership.
      </p>
    </div>
  );
}

export default function Page({ params }: PageProps<"/projects/[slug]">) {
  return (
    <Suspense fallback={<div className="page" style={{ minHeight: "70vh" }} />}>
      <Project params={params} />
    </Suspense>
  );
}
