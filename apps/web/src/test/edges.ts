/**
 * Replaces everything outside our own code and database: who is logged in,
 * Stripe, alerts, emails, workflows and Next.js. Import it first in a
 * *.db.test.ts file, before the code under test.
 */

import { vi } from "vitest";

vi.mock("@vercel/functions", () => ({
  // One server has 2 connections, but several servers run at once. More here
  // lets several people wait on the same row together
  attachDatabasePool: (pool: { options: { max: number } }) => {
    pool.options.max = 10;
  },
}));
vi.mock("@web/lib/data/session", () => import("./session"));
vi.mock("@web/lib/stripe", () => import("./stripe"));
vi.mock("@web/lib/push", () => import("./push"));
vi.mock("next/cache", () => ({ io: async () => {} }));
vi.mock("next/server", async () => ({
  after: (await import("./background")).after,
}));
vi.mock("workflow/api", async () => ({
  start: (await import("./background")).start,
}));
vi.mock("workflow", () => import("./background"));

// Without a key, no email is sent
vi.stubEnv("RESEND_API_KEY", "");

// Links to files are signed on this machine, without asking the bucket
vi.stubEnv("AWS_ACCESS_KEY_ID", "test");
vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test");
vi.stubEnv("AWS_REGION", "ap-southeast-1");
vi.stubEnv("AWS_ENDPOINT_URL_S3", "http://127.0.0.1:1");
