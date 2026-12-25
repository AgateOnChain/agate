/* Starts both halves of Agate on this machine: the partner that answers lookups, and the site that passes them on. */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const [mode = "dev", ...rest] = process.argv.slice(2);
const run = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: "inherit" });
  if (status) process.exit(status);
};

const hasKey = existsSync(".env.partner") && existsSync(".env.local") && /^NEXT_PUBLIC_PARTNER_KEY=.+$/m.test(readFileSync(".env.local", "utf8"));
if (!hasKey) run(process.execPath, ["scripts/partner-key.mjs"]);
run("npm", ["run", "--silent", "partner:build"]);

const { port } = new URL(/^PARTNER_URL=(.+)$/m.exec(readFileSync(".env.local", "utf8"))?.[1] ?? "http://localhost:8787");
// Settings for the providers, such as HELIUS_API_KEY, may stand in either file.
const started = [
  spawn(process.execPath, ["--env-file=.env.local", "--env-file=.env.partner", "dist/partner.mjs"], { stdio: "inherit", env: { ...process.env, PORT: port } }),
  spawn(process.execPath, ["node_modules/next/dist/bin/next", mode, ...rest], { stdio: "inherit" }),
];
const stop = () => started.forEach((p) => p.kill());
for (const p of started) p.on("exit", stop);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
