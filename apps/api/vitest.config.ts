import { defineConfig } from "vitest/config";
import { config as loadEnv } from "dotenv";

loadEnv({ path: "../../.env" });

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false, // tests share one Postgres database
    setupFiles: ["./test/setup.ts"],
    testTimeout: 20_000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
    },
  },
});
