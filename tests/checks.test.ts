import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import pkg from "../package.json";

const read = (file: string) => readFileSync(file, "utf8");
const commands = (text: string) => [...text.matchAll(/npm (?:run [\w:-]+|test)/g)].map((m) => m[0]);

const checks = [...read(".github/workflows/checks.yml").matchAll(/^\s+run: (npm (?:run [\w:-]+|test))$/gm)].map((m) => m[1]);

/** The block of commands that follows a sentence. */
const blockAfter = (file: string, sentence: string) => {
  const text = read(file);
  expect(text, file).toContain(sentence);
  return commands(text.slice(text.indexOf(sentence)).split("```")[1]);
};

describe("the checks on GitHub", () => {
  it("run scripts that exist", () => {
    for (const command of checks) expect(Object.keys(pkg.scripts), command).toContain(command.replace(/^npm (run )?/, ""));
  });

  it("build the site and both forms of the partner", () => {
    expect(checks).toEqual(expect.arrayContaining(["npm run build", "npm run partner:build", "npm run partner:edge"]));
  });

  it("are the ones the README, the contribution guide and the pull request form ask for", () => {
    expect(blockAfter("README.md", "The checks that run on every push:")).toEqual(checks);
    expect(blockAfter("CONTRIBUTING.md", "Run the checks that also run on GitHub:")).toEqual(checks);
    expect(commands(read(".github/PULL_REQUEST_TEMPLATE.md"))).toEqual(checks);
  });
});
