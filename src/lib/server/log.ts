import "server-only";

/** Solana addresses and signatures, wherever they stand in a text. */
const ADDRESS = /[1-9A-HJ-NP-Za-km-z]{32,90}/g;

/**
 * Writes a problem to the server's log without what was looked up. An error of a provider can repeat the
 * address it was asked about, and a log that names no address cannot say what someone searched for.
 */
export function note(level: "warn" | "error", where: string, problem?: unknown) {
  const text = problem instanceof Error ? (level === "error" ? (problem.stack ?? problem.message) : problem.message) : problem === undefined ? "" : String(problem);
  console[level](`${where} ${text.replace(ADDRESS, "[address]")}`.trim());
}
