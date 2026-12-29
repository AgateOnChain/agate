import { countCommits, type BuildLog, type Commit } from "./history";

/**
 * The commits made since `build-log.json` was written, read from the public repository on GitHub.
 * The file is the ground the count stands on: GitHub is asked only for what came after its newest commit.
 * An answer that is incomplete or does not continue the file is refused, so a number is never half right.
 */

export const COMMITS_FRESH_MS = 10 * 60_000;
const PAGE = 100;
const MAX_PAGES = 10;

/** GitHub could not be read, or its answer does not continue the recorded history. */
export class HistoryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HistoryError";
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function commitOf(item: unknown): Commit {
  const commit = isObject(item) ? item.commit : null;
  const author = isObject(commit) ? commit.author : null;
  const sha = isObject(item) ? item.sha : null;
  const message = isObject(commit) ? commit.message : null;
  const date = isObject(author) ? author.date : null;
  if (typeof sha !== "string" || !/^[0-9a-f]{40}$/.test(sha) || typeof message !== "string" || typeof date !== "string" || Number.isNaN(Date.parse(date))) {
    throw new HistoryError("a commit has an unexpected shape");
  }
  return { hash: sha.slice(0, 7), title: message.split("\n", 1)[0].trim().slice(0, 140), at: date };
}

export interface HistoryOptions {
  recorded: BuildLog;
  /** One page of GitHub's comparison between the newest recorded commit and the main branch, parsed as JSON. */
  fetchPage(base: string, page: number, perPage: number): Promise<unknown>;
  now?: () => number;
  freshMs?: number;
  retryMs?: number;
}

/** Reads the history at most once per `freshMs`. While GitHub fails, the last good reading stands in and keeps its own date. */
export function createHistoryReader({ recorded, fetchPage, now = Date.now, freshMs = COMMITS_FRESH_MS, retryMs = 60_000 }: HistoryOptions): () => Promise<BuildLog> {
  let copy: BuildLog | null = null;
  let nextAt = -Infinity;
  let running: Promise<BuildLog> | null = null;

  async function load(): Promise<BuildLog> {
    // Taken before asking, so a reading that crosses midnight does not claim the new day.
    const asked = now();
    const commits: Commit[] = [];
    let total = 0;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const body = await fetchPage(recorded.at, page, PAGE);
      if (!isObject(body) || !Array.isArray(body.commits) || !Number.isSafeInteger(body.total_commits)) throw new HistoryError("the comparison has an unexpected shape");
      if (body.status !== "ahead" && body.status !== "identical") throw new HistoryError("the main branch does not continue the recorded history");
      total = body.total_commits as number;
      commits.push(...body.commits.map(commitOf));
      if (commits.length >= total || body.commits.length === 0) break;
    }
    if (commits.length !== total) throw new HistoryError(`${commits.length} of ${total} commits were read`);
    // The comparison lists the oldest first.
    return countCommits(recorded, commits.reverse(), asked);
  }

  return async () => {
    if (running) return running;
    if (now() < nextAt) {
      if (copy) return copy;
      throw new HistoryError("GitHub failed a moment ago and is left alone");
    }
    running = load()
      .then(
        (log) => {
          copy = log;
          nextAt = now() + freshMs;
          return log;
        },
        (err: unknown) => {
          nextAt = now() + retryMs;
          if (copy) return copy;
          throw err;
        },
      )
      .finally(() => {
        running = null;
      });
    return running;
  };
}
