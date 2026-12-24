/**
 * Writes src/content/build-log.json from the git history of this repository: how many commits there are,
 * on which days they were made, and the titles of the newest ones. The home page shows exactly this file.
 * Days are the ones the commits themselves carry. No names and no addresses are written.
 *
 *   npm run build-log
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LATEST = 6;
const run = (command, args) => execFileSync(command, args, { encoding: "utf8", maxBuffer: 1 << 26 });

const commits = run("git", ["log", "--format=%h%x09%ad%x09%s", "--date=iso-strict"])
  .trim()
  .split("\n")
  .map((line) => {
    const [hash, at, ...title] = line.split("\t");
    return { hash, title: title.join("\t"), at };
  });

const days = {};
for (const c of [...commits].reverse()) days[c.at.slice(0, 10)] = (days[c.at.slice(0, 10)] ?? 0) + 1;

// The suite is run and not only listed: a listing misses tests that are made in a loop. A failing test stops the script here.
const report = join(mkdtempSync(join(tmpdir(), "agate-")), "tests.json");
run("npx", ["vitest", "run", "--reporter=json", `--outputFile=${report}`]);
const tests = JSON.parse(readFileSync(report, "utf8")).numPassedTests;
const log = { readOn: commits[0].at.slice(0, 10), at: commits[0].hash, total: commits.length, tests, days, latest: commits.slice(0, LATEST) };

mkdirSync("src/content", { recursive: true });
writeFileSync("src/content/build-log.json", JSON.stringify(log, null, 2) + "\n");
console.log(`${log.total} commits on ${Object.keys(days).length} days, ${tests} tests, newest ${log.at}`);
