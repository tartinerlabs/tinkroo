import { Alert, buttonVariants } from "@heroui/react";
import { serializePayoutsStart } from "@web/app/api/payouts/start/search-params";
import type { OwnerOnboarding } from "@web/lib/data/types";
import NextLink from "next/link";
import { serializeOnboarding } from "../onboarding/search-params";

type State = Pick<
  OwnerOnboarding,
  "profile" | "payouts" | "payoutsStarted" | "payoutsActionNeeded"
>;

/**
 * The Get paid step. Setup itself happens on Stripe's own page; the button
 * goes there through /api/payouts/start, and Stripe sends the Maker back.
 */
export function PayoutsStep({
  state,
  error,
}: {
  state: State;
  /** From a failed trip to Stripe. */
  error?: string;
}) {
  // Stripe's form starts from "About you", so that comes first
  if (!state.profile)
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-muted text-sm">
          Add your details first. We use your name and phone to start your
          payouts form.
        </p>
        <NextLink
          href={serializeOnboarding("/maker/onboarding", {
            step: "profile",
          })}
          className={buttonVariants({ variant: "primary" })}
        >
          Add your details
        </NextLink>
      </div>
    );

  const [message, cta] = state.payouts
    ? state.payoutsActionNeeded
      ? ["Stripe needs a few more details from you.", "Update details"]
      : ["Payouts are on. Earnings go to your bank account.", null]
    : state.payoutsStarted
      ? state.payoutsActionNeeded
        ? ["Stripe needs a few more details from you.", "Continue on Stripe"]
        : [
            "Stripe is checking your details. This usually takes a few minutes.",
            "Check my details",
          ]
      : [
          "You'll fill in a short form on Stripe's secure page, then come back here.",
          "Set up payouts",
        ];

  return (
    <div className="flex flex-col items-start gap-4">
      {error && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Couldn't open Stripe</Alert.Title>
            <Alert.Description>{error}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      <p className="text-muted text-sm">{message}</p>
      {cta && (
        // A plain link: the route redirects off-site to Stripe
        <a
          href="/api/payouts/start"
          className={buttonVariants({
            variant: state.payoutsStarted ? "outline" : "primary",
          })}
        >
          {cta}
        </a>
      )}
    </div>
  );
}

/**
 * Payouts on the Profile page: Stripe needing details, or a way to see
 * payouts and change bank details on Stripe's Express Dashboard.
 */
export function PayoutsCard({ state }: { state: State }) {
  if (!state.payoutsStarted) return null;
  if (state.payoutsActionNeeded || !state.payouts)
    return (
      <Alert status="warning">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>
            {state.payoutsActionNeeded
              ? "Stripe needs a few more details"
              : "Payouts aren't on yet"}
          </Alert.Title>
          <Alert.Description>
            {state.payoutsActionNeeded
              ? "Until you add them, we can't pay you for new orders. "
              : "Stripe is checking your details. "}
            <a
              href={serializePayoutsStart("/api/payouts/start", {
                from: "profile",
              })}
            >
              {state.payoutsActionNeeded ? "Update details" : "Check on Stripe"}
            </a>
          </Alert.Description>
        </Alert.Content>
      </Alert>
    );
  return (
    <p className="text-muted text-sm">
      Payouts are on.{" "}
      <a
        href={serializePayoutsStart("/api/payouts/start", {
          kind: "dashboard",
          from: "profile",
        })}
        className="text-link underline"
      >
        See payouts and bank details on Stripe
      </a>
    </p>
  );
}
