import "server-only";
import recorded from "@/content/build-log.json";
import { createHistoryReader, HistoryError } from "./live";

const REPOSITORY = "https://api.github.com/repos/AgateOnChain/agate";

async function fetchPage(base: string, page: number, perPage: number): Promise<unknown> {
  const token = process.env.GITHUB_TOKEN?.trim();
  const res = await fetch(`${REPOSITORY}/compare/${base}...main?per_page=${perPage}&page=${page}`, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "agate",
      "x-github-api-version": "2022-11-28",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new HistoryError(`GitHub answered ${res.status}`);
  return res.json();
}

/** The project's git history up to now. One reading serves every visitor for ten minutes. */
export const getHistory = createHistoryReader({ recorded, fetchPage });
