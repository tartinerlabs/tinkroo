import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) =>
  fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@mobile": path("./apps/mobile/src"),
      "@web": path("./apps/web/src"),
      // Next.js swaps this in itself; outside Next.js it isn't installed
      "server-only": path(
        "./apps/web/node_modules/next/dist/compiled/server-only/empty.js",
      ),
    },
  },
  test: {
    // Tests never reach a real service, whatever the shell has set
    env: {
      BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret",
      STRIPE_SECRET_KEY: "sk_test_unused",
    },
    projects: [
      {
        test: {
          name: "unit",
          include: ["{apps,packages}/*/src/**/*.test.ts"],
          exclude: ["**/*.db.test.ts"],
          env: { DATABASE_URL: "postgres://blocked@127.0.0.1:1/none" },
        },
      },
      {
        test: {
          name: "db",
          include: ["apps/web/src/**/*.db.test.ts"],
          globalSetup: ["apps/web/src/test/postgres.ts"],
          fileParallelism: false,
        },
      },
    ],
  },
});
