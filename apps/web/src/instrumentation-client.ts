import posthog from "posthog-js";

posthog.init(process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN as string, {
  api_host: "https://eu.i.posthog.com",
  defaults: "2026-05-30",
  // A "Stop emails" link names an account and works without logging in
  mask_personal_data_properties: true,
  custom_personal_data_properties: ["user", "signature"],
});
