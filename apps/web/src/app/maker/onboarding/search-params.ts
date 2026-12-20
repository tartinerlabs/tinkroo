import type { Route } from "next";
import {
  createLoader,
  createSerializer,
  parseAsString,
  parseAsStringLiteral,
  type UrlKeys,
} from "nuqs/server";

export const SETUP_STEPS = [
  "profile",
  "printers",
  "filament",
  "pickup",
  "prices",
  "payouts",
] as const;

export const onboardingSearchParams = {
  // Old links say "printer"
  step: parseAsStringLiteral([...SETUP_STEPS, "printer"]),
  /** A printer id, or "new". */
  printer: parseAsString,
  /** "profile" to go back there. */
  from: parseAsStringLiteral(["profile"]),
  /** Set when going to Stripe failed. */
  payoutsError: parseAsString,
};

const onboardingUrlKeys: UrlKeys<typeof onboardingSearchParams> = {
  payoutsError: "payouts_error",
};

export const loadOnboardingSearchParams = createLoader(onboardingSearchParams, {
  urlKeys: onboardingUrlKeys,
});

export const serializeOnboarding = createSerializer<
  typeof onboardingSearchParams,
  Route,
  Route
>(onboardingSearchParams, { urlKeys: onboardingUrlKeys });
