import posthog from "posthog-js";

posthog.init(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN as string, {
  api_host: "https://eu.i.posthog.com",
  defaults: "2026-05-30",
});
