import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Checks against Solana mainnet. Run with `npm run test:live`. Not part of the default test run.
export default defineConfig({
  test: {
    include: ["tests/live/**/*.live.ts"],
    environment: "node",
    testTimeout: 120_000,
    fileParallelism: false,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
});
