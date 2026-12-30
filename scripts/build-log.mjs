/**
 * Writes src/content/build-log.json from the git history of this repository: how many commits there are,
 * on which days they were made, and the titles of the newest ones. The home page shows exactly this file.
 * Times and days follow the project's clock, whatever zone a commit was made in, as `src/lib/build/history.ts`
 * does for the commits the site reads from GitHub. No names and no addresses are written.
 *
 *   npm run build-log
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LATEST = 6;
/** The commit that stores this file. It counts, but says nothing about the product, so it is not listed. */
const OWN = "Refresh the build log";
const run = (command, args, env = {}) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 1 << 26, env: { ...process.env, ...env } });

// A shallow clone holds only the newest commits. Counting those would put a number on the home page that is too small.
if (run("git", ["rev-parse", "--is-shallow-repository"]).trim() === "true") {
  console.error("This clone holds only a part of the history. Run `git fetch --unshallow` first.");
  process.exit(1);
}

const commits = run("git", ["log", "--format=%h%x09%ad%x09%s", "--date=iso-strict-local"], { TZ: "CET" })
  .trim()
  .split("\n")
  .map((line) => {
    const [hash, at, ...title] = line.split("\t");
    return { hash, title: title.join("\t"), at };
  });

const days = {};
for (const c of [...commits].reverse()) days[c.at.slice(0, 10)] = (days[c.at.slice(0, 10)] ?? 0) + 1;

const log = {
  readOn: commits[0].at.slice(0, 10),
  at: commits[0].hash,
  total: commits.length,
  tests: 0,
  days,
  latest: commits.filter((c) => c.title !== OWN).slice(0, LATEST),
};
const save = () => writeFileSync("src/content/build-log.json", JSON.stringify(log, null, 2) + "\n");
mkdirSync("src/content", { recursive: true });

// Saved before the suite runs, because the suite checks this file too. The suite is run and not only listed:
// a listing misses tests that are made in a loop. A failing test stops the script here.
save();
const report = join(mkdtempSync(join(tmpdir(), "agate-")), "tests.json");
run("npx", ["vitest", "run", "--reporter=json", `--outputFile=${report}`]);
log.tests = JSON.parse(readFileSync(report, "utf8")).numPassedTests;
save();
console.log(`${log.total} commits on ${Object.keys(days).length} days, ${log.tests} tests, newest ${log.at}`);
