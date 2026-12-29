import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const policy = readFileSync("SECURITY.md", "utf8");
const row = policy.split("\n").find((line) => line.startsWith("| The server contacts fixed hosts only.")) ?? "";
const named = (text: string) => [...text.matchAll(/`((?:src|tests)\/[^`]+|next\.config\.ts)`/g)].map((m) => m[1]);

/** The code that runs in the browser reaches this origin only, which the Content-Security-Policy enforces. */
const inBrowser = /^src\/(?:components|lib\/client)\//;

describe("the security policy", () => {
  it("names every server file that sends a request, and no other", () => {
    const senders = readdirSync("src", { recursive: true, encoding: "utf8" })
      .map((file) => `src/${file.replaceAll("\\", "/")}`)
      .filter((file) => /\.tsx?$/.test(file) && !inBrowser.test(file))
      .filter((file) => /\bfetch(?:er)?\(/.test(readFileSync(file, "utf8")));
    expect(senders.length).toBeGreaterThan(0);
    expect(named(row).filter((file) => file.startsWith("src/")).sort()).toEqual(senders.sort());
  });

  it("points to files that exist", () => {
    for (const file of named(policy)) expect(existsSync(file), file).toBe(true);
  });
});
